"""PPO on the Bichon world.

    PYTHONPATH=python .venv/bin/python python/train_ppo.py --name first --minutes 30

Several worlds run side by side, each with its own characters; together they are one
batch. The world never ends, so there are no episodes: a rollout is cut off wherever
it is and the value of the last state stands in for the rest.

Reward per step, from the differences of the running totals the environment reports:
    level_weight * (level gained, with progress)  +  hit_weight * (blows landed)
    + gold_weight * (gold picked up or earned)  -  death_weight * (deaths)
"""

import argparse
import csv
import json
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

from mccrystal import CrystalWorlds, Stat
from mccrystal.model import ActorCritic

p = argparse.ArgumentParser()
p.add_argument("--name", default="run")
p.add_argument("--worlds", type=int, default=6)
p.add_argument("--agents", type=int, default=64)
p.add_argument("--seed", type=int, default=1)
p.add_argument("--rollout", type=int, default=128)
p.add_argument("--minutes", type=float, default=30, help="wall-clock budget")
p.add_argument("--epochs", type=int, default=3)
p.add_argument("--minibatches", type=int, default=8)
p.add_argument("--lr", type=float, default=3e-4)
p.add_argument("--gamma", type=float, default=0.998)
p.add_argument("--lam", type=float, default=0.95)
p.add_argument("--clip", type=float, default=0.2)
p.add_argument("--entropy", type=float, default=0.01)
p.add_argument("--value-weight", type=float, default=0.5)
p.add_argument("--level-weight", type=float, default=10.0)
p.add_argument("--hit-weight", type=float, default=0.1)
p.add_argument("--death-weight", type=float, default=0.5)
p.add_argument("--gold-weight", type=float, default=0.002, help="per gold picked up or earned")
p.add_argument("--life-hours", type=float, default=6, help="game hours before a world starts over with new characters")
p.add_argument("--device", default="auto")
p.add_argument("--resume", default=None)
args = p.parse_args()

device = torch.device(("mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu")
                      if args.device == "auto" else args.device)
torch.manual_seed(args.seed)
out = Path(__file__).resolve().parents[1] / "runs" / args.name
out.mkdir(parents=True, exist_ok=True)
(out / "args.json").write_text(json.dumps(vars(args), indent=1))


def reward_of(before, after):
    return (args.level_weight * (after[:, Stat.LEVEL] - before[:, Stat.LEVEL])
            + args.hit_weight * (after[:, Stat.HITS] - before[:, Stat.HITS])
            + args.gold_weight * (after[:, Stat.GOLD_GAINED] - before[:, Stat.GOLD_GAINED])
            - args.death_weight * (after[:, Stat.DEATHS] - before[:, Stat.DEATHS])).astype(np.float32)


life_steps = None
if args.life_hours > 0:
    life_steps = int(args.life_hours * 3600 / 0.2)
with CrystalWorlds(args.worlds, args.agents, seed=args.seed, life_steps=life_steps) as env:
    n, T = env.num_envs, args.rollout
    net = ActorCritic(env.channels, env.side, env.self_size, env.num_actions).to(device)
    optimiser = torch.optim.Adam(net.parameters(), lr=args.lr, eps=1e-5)
    steps = 0
    if args.resume:
        saved = torch.load(args.resume, map_location=device)
        if "net" in saved:
            net.load_state_dict(saved["net"]); optimiser.load_state_dict(saved["optimiser"]); steps = saved.get("steps", 0)
        else:
            net.load_state_dict(saved)

    def save():
        torch.save({"net": net.state_dict(), "optimiser": optimiser.state_dict(), "steps": steps}, out / "policy.pt")
    print(f"device {device}, {n} characters in {args.worlds} worlds, rollout {T}, "
          f"{sum(x.numel() for x in net.parameters()):,} parameters", flush=True)

    grids = torch.empty((T, n, env.channels, env.side, env.side))
    owns = torch.empty((T, n, env.self_size))
    masks = torch.empty((T, n, env.num_actions), dtype=torch.uint8)
    actions = torch.empty((T, n), dtype=torch.long)
    log_probs = torch.empty((T, n))
    values = torch.empty((T + 1, n))
    rewards = torch.empty((T, n))
    fresh = torch.zeros((T, n))          # 1 where the step ended in a brand new world

    obs, stats = env.reset()
    log = csv.writer(open(out / "log.csv", "a", newline=""))
    log.writerow(["update", "steps", "wall_s", "game_h", "reward", "level", "kills_per_h", "deaths_per_h", "hits_per_h",
                  "policy_loss", "value_loss", "entropy", "sps", "env_s", "infer_s", "learn_s"])
    start = time.perf_counter()
    update = 0
    first_steps = steps

    while time.perf_counter() - start < args.minutes * 60 and not env.closed:
        update += 1
        t_env = t_infer = 0.0
        first = stats.copy()
        for t in range(T):
            a = time.perf_counter()
            grids[t] = torch.from_numpy(obs["grid"]); owns[t] = torch.from_numpy(obs["self"]); masks[t] = torch.from_numpy(obs["mask"])
            with torch.no_grad():
                logits, value = net(grids[t].to(device), owns[t].to(device), masks[t].to(device))
                dist = torch.distributions.Categorical(logits=logits)
                action = dist.sample()
            actions[t] = action.cpu(); log_probs[t] = dist.log_prob(action).cpu(); values[t] = value.cpu()
            b = time.perf_counter()
            before = stats.copy()
            obs, stats = env.step(actions[t].numpy().astype(np.int32))
            reward = reward_of(before, stats)
            reward[env.fresh] = 0                      # totals of the old and the new world are unrelated
            rewards[t] = torch.from_numpy(reward); fresh[t] = torch.from_numpy(env.fresh.astype(np.float32))
            if env.fresh.any(): first[env.fresh] = stats[env.fresh]
            c = time.perf_counter()
            t_infer += b - a; t_env += c - b
        with torch.no_grad():
            values[T] = net(torch.from_numpy(obs["grid"]).to(device), torch.from_numpy(obs["self"]).to(device),
                            torch.from_numpy(obs["mask"]).to(device))[1].cpu()
        steps += T * n

        # Generalised advantage estimation over a stream that never terminates.
        advantages = torch.empty((T, n))
        running = torch.zeros(n)
        for t in reversed(range(T)):
            keep = 1 - fresh[t]                        # nothing carries over into a new world
            delta = rewards[t] + args.gamma * values[t + 1] * keep - values[t]
            running = delta + args.gamma * args.lam * keep * running
            advantages[t] = running
        returns = advantages + values[:T]

        a = time.perf_counter()
        flat = lambda x: x.reshape(T * n, *x.shape[2:])
        b_grid, b_own, b_mask, b_action = flat(grids), flat(owns), flat(masks), flat(actions)
        b_logp, b_adv, b_ret = flat(log_probs), flat(advantages), flat(returns)
        size = T * n // args.minibatches
        for _ in range(args.epochs):
            order = torch.randperm(T * n)
            for m in range(args.minibatches):
                rows = order[m * size:(m + 1) * size]
                logits, value = net(b_grid[rows].to(device), b_own[rows].to(device), b_mask[rows].to(device))
                dist = torch.distributions.Categorical(logits=logits)
                adv = b_adv[rows].to(device)
                adv = (adv - adv.mean()) / (adv.std() + 1e-8)
                ratio = (dist.log_prob(b_action[rows].to(device)) - b_logp[rows].to(device)).exp()
                policy_loss = -torch.min(ratio * adv, ratio.clamp(1 - args.clip, 1 + args.clip) * adv).mean()
                value_loss = F.mse_loss(value, b_ret[rows].to(device))
                entropy = dist.entropy().mean()
                loss = policy_loss + args.value_weight * value_loss - args.entropy * entropy
                optimiser.zero_grad()
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), 0.5)
                optimiser.step()
        t_learn = time.perf_counter() - a

        wall = time.perf_counter() - start
        hours = T * env.seconds_per_step / 3600 * n      # character-hours in this rollout
        gained = stats - first
        row = [update, steps, round(wall, 1), round(steps / n * env.seconds_per_step / 3600, 3), round(rewards.mean().item(), 5),
               round(stats[:, Stat.LEVEL].mean(), 3), round(gained[:, Stat.KILLS].sum() / hours, 2),
               round(gained[:, Stat.DEATHS].sum() / hours, 2), round(gained[:, Stat.HITS].sum() / hours, 1),
               round(policy_loss.item(), 4), round(value_loss.item(), 4), round(entropy.item(), 3), round((steps - first_steps) / wall),
               round(t_env, 1), round(t_infer, 1), round(t_learn, 1)]
        log.writerow(row)
        if update % 5 == 1:
            print(f"update {update:4d}  {steps/1e6:6.2f}M steps  {wall/60:5.1f} min  level {row[5]:.2f}  kills/h {row[6]:6.1f}  "
                  f"deaths/h {row[7]:5.2f}  reward {row[4]:.4f}  entropy {row[11]:.2f}  {row[12]:,} steps/s "
                  f"(env {t_env:.1f}s infer {t_infer:.1f}s learn {t_learn:.1f}s)", flush=True)
        if update % 20 == 0:
            save()

    save()
    print(f"saved {out / 'policy.pt'} after {steps:,} steps", flush=True)
