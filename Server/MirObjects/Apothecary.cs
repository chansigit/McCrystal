using Server.MirDatabase;
using Server.MirEnvir;
using S = ServerPackets;

namespace Server.MirObjects
{
    /// <summary>
    /// A player at the old herbalist's stove. One poisonous herb alone is treated, up to five at a time; two to four others
    /// are boiled together, and make a medicine if they belong together. As at a fire, the herbs stay in the bag until
    /// the pot comes off, and whatever interrupts it costs nothing.
    /// The client asks with keys of the NPC: [@BREW] for what is known, [@BREW 3 17] with places in the bag, [@BREW OFF].
    /// </summary>
    public sealed class Apothecary
    {
        /// <summary>The timer the client shows, and what the key of the one that carries the recipes begins with.</summary>
        public const string TimerKey = "brew", BookKey = "brews:";
        public const string Keeper = "Herbalist";
        public const int Reach = 5, Batch = 5, Seconds = 10;
        /// <summary>The longest the strength of a medicine can be drawn out by taking more.</summary>
        public const long Longest = 60 * 60 * 1000;
        private const string Call = "[@BREW";

        private static Envir Envir => Envir.Main;
        private readonly PlayerObject player;
        private NPCObject stove;
        private ulong[] pot;
        private long since;

        public Apothecary(PlayerObject player) => this.player = player;
        public bool Busy => pot != null;

        public bool Command(uint id, string key)
        {
            if (key != Call + "]" && !key.StartsWith(Call + " ", StringComparison.Ordinal)) return false;
            string[] words = key[Call.Length..].TrimEnd(']').Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (words.Length > 0 && words[0] == "OFF") { if (Busy) TakeOff(); return true; }
            if (player.CurrentMap.NPCs.FirstOrDefault(n => n.ObjectID == id) is not { } npc || npc.Info.FileName != Keeper) return true;
            if (!Functions.InRange(npc.CurrentLocation, player.CurrentLocation, Reach)) { Say("走近一点，药炉在白景琦身边。"); return true; }
            if (words.Length == 0) { Tell(); return true; }
            if (Busy || player.Cook.Busy) return true;
            Start(npc, words);
            return true;
        }

        private void Start(NPCObject npc, string[] words)
        {
            UserItem[] bag = player.Info.Inventory;
            var herbs = new List<UserItem>();
            foreach (string word in words)
            {
                if (!int.TryParse(word, out int slot) || slot < 0 || slot >= bag.Length || bag[slot] is not { } herb || !Envir.Medicines.Takes(herb.Info)) return;
                herbs.Add(herb);
            }
            if (herbs.Count > Medicines.Most) { Say($"药罐小，最多放 {Medicines.Most} 味。"); return; }
            if (herbs.Select(h => h.Info).Distinct().Count() != herbs.Count) { Say("同一味药放一份就够了。"); return; }
            UserItem raw = herbs.FirstOrDefault(h => h.Info.Shape == Medicines.RawShape);
            if (raw != null && herbs.Count > 1) { Say($"{raw.Info.FriendlyName}有毒，要先单独炮制过，才能和别的药一起煎。"); return; }
            if (raw == null && herbs.Count == 1) { Say("一味药不成方，至少要配两味。只有带毒的才单独炮制。"); return; }
            stove = npc;
            pot = herbs.Select(h => h.UniqueID).ToArray();
            since = Envir.Time;
            player.Enqueue(new S.SetTimer { Key = TimerKey, Seconds = Seconds });
            Say(raw != null ? $"{raw.Info.FriendlyName}下了炉，慢慢去它的毒。" : "药下了罐，看准火候。");
        }

        public void Process()
        {
            if (!Busy) return;
            if (player.Dead || stove.CurrentMap != player.CurrentMap || !Functions.InRange(stove.CurrentLocation, player.CurrentLocation, Reach))
                Stop("你离开了药炉，药没有煎成。");
            else if (pot.Any(id => Find(id) < 0)) Stop("药材不见了，没有煎成。");
            else if (CookBook.At(Envir.Time - since, Seconds) == CookBook.Doneness.Burnt) TakeOff();
        }

        /// <summary>How many of a batch of poisonous herbs come out well.</summary>
        public static int Treat(CookBook.Doneness stage, int batch) => stage switch
        {
            CookBook.Doneness.Perfect => batch,
            CookBook.Doneness.Done => (batch + 1) / 2,
            _ => 0,
        };

        private void TakeOff()
        {
            int[] slots = pot.Select(Find).ToArray();
            if (slots.Any(slot => slot < 0)) { Stop("药材不见了，没有煎成。"); return; }
            CookBook.Doneness stage = CookBook.At(Envir.Time - since, Seconds);
            if (stage == CookBook.Doneness.Raw) { Stop("火候还差得远，药没有煎成，材料还在。"); return; }
            UserItem[] herbs = slots.Select(slot => player.Info.Inventory[slot]).ToArray();
            bool perfect = stage == CookBook.Doneness.Perfect;

            if (herbs[0].Info.Shape == Medicines.RawShape)
            {
                int batch = Math.Min(Batch, (int)herbs[0].Count), good = Treat(stage, batch);
                string name = herbs[0].Info.FriendlyName;
                if (good > 0 && Envir.GetItemInfo(Medicines.Treated + herbs[0].Info.Name) is { } treated)
                {
                    if (!Give(treated, good, slots, batch)) return;
                    Stop(perfect ? $"火候正好，{name}的毒去尽了。" : $"火候差一点，{batch} 份{name}只成了 {good} 份。");
                }
                else { Spend(slots[0], batch); Stop($"糟了，{name}炒成了炭。"); }
                return;
            }

            if (stage == CookBook.Doneness.Burnt)
            {
                foreach (int slot in slots) Spend(slot, 1);
                Stop("糟了，药煎干了，一罐都糊了！");
                return;
            }
            var (match, medicine) = Envir.Medicines.Try(herbs.Select(h => h.Info).ToHashSet());
            if (match == Medicines.Match.Right)
            {
                if (!Give(medicine.Item, perfect ? 2 : 1, slots, 1)) return;
                Stop(perfect ? "火候正好！" : "煎成了，火候差一点。");
                int flag = Medicines.FirstFlag + medicine.Line.Number;
                if (!player.Info.Flags[flag])
                {
                    player.Info.Flags[flag] = true;
                    Say($"你悟出了一张方子：{medicine.Line.Name}（{medicine.Line.Kind}）。");
                }
                Tell();
                return;
            }
            // What is precious is fished out again, so that trying costs only what grows everywhere.
            bool saved = false;
            for (int i = 0; i < slots.Length; i++)
                if (herbs[i].Info.Effect >= 2) saved = true;
                else Spend(slots[i], 1);
            Stop(match switch
            {
                Medicines.Match.Missing => "药性合得来，只是还缺了什么。",
                Medicines.Match.TooMany => "方子对了大半，可是多放了东西。",
                Medicines.Match.OneWrong => "差一点就成了，有一味不对。",
                Medicines.Match.Clash => "罐里冒出一股怪味！半夏和附子相反，不能同用。",
                _ => "这几味凑不到一处，成了一罐药渣。",
            } + (saved ? "贵重的那味捞了回来。" : ""));
            if (match == Medicines.Match.Clash)
                player.ApplyPoison(new Poison { PType = PoisonType.Green, Duration = 6, TickSpeed = 1000, Value = 6 }, null, true, false);
        }

        /// <summary>Puts what was made in the bag and takes the herbs out; false, with nothing changed, when there is no room.</summary>
        private bool Give(ItemInfo info, int count, int[] slots, int each)
        {
            UserItem made = Envir.CreateFreshItem(info);
            made.Count = (ushort)count;
            // A herb of which this was the last makes the room itself.
            if (slots.All(slot => player.Info.Inventory[slot].Count > each) && !player.CanGainItem(made)) { Stop("背包满了，药没处放，材料还在。"); return false; }
            foreach (int slot in slots) Spend(slot, each);
            player.GainFound(made);
            return true;
        }

        /// <summary>Every medicine, a line each: number|name|kind|herbs|minutes|what it does|riddle, the herbs only of those found out.</summary>
        private void Tell()
        {
            player.Enqueue(new S.SetTimer
            {
                Key = BookKey + string.Join('\n', Envir.Medicines.All.Select(m => string.Join('|', m.Line.Number, m.Line.Name, m.Line.Kind,
                    player.Info.Flags[Medicines.FirstFlag + m.Line.Number] ? string.Join('+', m.Line.Herbs) : "", m.Line.Minutes,
                    string.Join(',', m.Line.Does.Select(d => $"{d.What}:{d.Much}")), m.Line.Riddle)))
            });
        }

        private static readonly (BuffType Buff, Stat Stat)[] Strengths =
        {
            (BuffType.Impact, Stat.MaxDC), (BuffType.Magic, Stat.MaxMC), (BuffType.Taoist, Stat.MaxSC), (BuffType.Storm, Stat.AttackSpeed),
            (BuffType.HealthAid, Stat.HP), (BuffType.ManaAid, Stat.MP), (BuffType.Defence, Stat.MaxAC), (BuffType.MagicDefence, Stat.MaxMAC),
            (BuffType.BagWeight, Stat.BagWeight),
        };

        /// <summary>
        /// Takes a medicine; false when it would do nothing. More of the same lasts longer, up to an hour; a stronger one takes the
        /// place of a weaker, and a weaker does not draw out a stronger.
        /// </summary>
        public bool Take(UserItem item)
        {
            if (item.Info.Effect == 1) // against poison
            {
                if (player.PoisonList.RemoveAll(p => p.PType is PoisonType.Green or PoisonType.Red) == 0) { Say("你没有中毒，留着吧。"); return false; }
                Say("一碗下去，毒解了。");
                return true;
            }
            foreach (var (type, stat) in Strengths)
            {
                int much = item.GetTotal(stat);
                if (much <= 0) continue;
                long lasts = item.Info.Durability * Settings.Minute;
                if (player.HasBuff(type, out Buff before) && !before.FlagForRemoval)
                {
                    int now = before.Stats[stat];
                    if (now > much) { Say("更强的药力还没过去，这会儿喝了也是白喝。"); return false; }
                    if (now == much && before.ExpireTime + lasts / 2 > Longest) { Say("药力正足，过一会儿再喝。"); return false; }
                    if (now < much) before.ExpireTime = 0;
                    else lasts = Math.Min(lasts, Longest - before.ExpireTime);
                    before.Stats = new Stats { [stat] = much };
                }
                player.AddBuff(type, player, (int)lasts, new Stats { [stat] = much });
            }
            return true;
        }

        private int Find(ulong id) => Array.FindIndex(player.Info.Inventory, item => item?.UniqueID == id);

        private void Spend(int slot, int count)
        {
            UserItem item = player.Info.Inventory[slot];
            player.Enqueue(new S.DeleteItem { UniqueID = item.UniqueID, Count = (ushort)count });
            if (item.Count > count) item.Count -= (ushort)count;
            else player.Info.Inventory[slot] = null;
            player.RefreshBagWeight();
            player.Report?.ItemChanged(item, (ushort)count, 1);
        }

        private void Stop(string why)
        {
            pot = null;
            stove = null;
            player.Enqueue(new S.ExpireTimer { Key = TimerKey });
            Say(why);
        }

        private void Say(string text) => player.ReceiveChat(text, ChatType.Hint);
    }
}
