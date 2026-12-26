using Server.MirDatabase;
using Server.MirEnvir;
using S = ServerPackets;

namespace Server.MirObjects
{
    /// <summary>
    /// A player who digs for herbs. As at a fire, the client shows a bar that runs for the time the server names, and when
    /// it is stopped decides how well the root comes out. Moving away or being hit breaks it off, and the plant stays.
    /// A client asks with the keys of an NPC: [@PICK] of a plant to begin and again to pull, and [@HERBAL] for what was found.
    /// </summary>
    public sealed class Herbalist
    {
        /// <summary>The timer the client shows while digging, and what the key of the one that carries the finds begins with.</summary>
        public const string TimerKey = "herb", BookKey = "herbal:";
        private const string Pick = "[@PICK]", Ask = "[@HERBAL]";
        public const int Reach = 1;

        private static Envir Envir => Envir.Main;
        private readonly PlayerObject player;
        private HerbPlant plant;
        private long since;
        private int seconds, health;

        public Herbalist(PlayerObject player) => this.player = player;

        public bool Command(uint id, string key)
        {
            if (key == Ask) { Tell(); return true; }
            if (key != Pick) return false;
            if (plant != null) { if (plant.ObjectID == id) Pull(); return true; }
            if (Envir.Herbs?.Find(player.CurrentMap, id) is not { } found) return true;
            if (!Functions.InRange(found.CurrentLocation, player.CurrentLocation, Reach)) return true;
            if (player.Dead || player.RidingMount || player.Cook.Busy || player.Apothecary.Busy) return true;
            if (found.Field.Herb.Class == Herbs.Tea && Herbs.TooWet(player.CurrentMap.Weather)) { Say("《茶经》说，其日有雨不采。等天晴了再来，有雾更好。"); return true; }
            Begin(found);
            return true;
        }

        private void Begin(HerbPlant found)
        {
            plant = found;
            plant.Diggers++;
            since = Envir.Time;
            seconds = 3 + found.Field.Rare;
            health = player.HP;
            player.Enqueue(new S.SetTimer { Key = TimerKey, Type = (byte)found.Field.Rare, Seconds = seconds });
            if (found.Field.Rare == 3 && found.Field.Herb.Class != Herbs.Tea) Rouse();
        }

        /// <summary>Snakes lie by what is precious.</summary>
        private void Rouse()
        {
            if (plant.Roused) return;
            plant.Roused = true;
            if (Envir.GetMonsterInfo("虎蛇") is not { } info) return;
            for (int i = 0; i < 2; i++)
            {
                MonsterObject snake = MonsterObject.GetMonster(info);
                snake.Target = player;
                snake.ActionTime = Envir.Time + 1500;
                if (!snake.Spawn(plant.CurrentMap, Functions.PointMove(plant.CurrentLocation, (MirDirection)Envir.Random.Next(8), 3)))
                    snake.Spawn(plant.CurrentMap, plant.CurrentLocation);
            }
            Say("旁边窜出两条蛇！");
        }

        public void Process()
        {
            if (plant == null) return;
            if (plant.Node == null) Stop("晚了一步，被别人挖走了。");
            else if (player.Dead || player.CurrentMap != plant.CurrentMap || !Functions.InRange(plant.CurrentLocation, player.CurrentLocation, Reach)) Stop("你走开了，药还长在那里。");
            else if (player.HP < health) Stop("你被打断了，药还长在那里。");
            else if (Envir.Time - since > seconds * 1000L + 500) Pull();
            else health = Math.Max(health, player.HP);
        }

        /// <summary>How many come out whole when it is pulled at a stage.</summary>
        public static int Yield(CookBook.Doneness stage, int rare) => stage switch
        {
            CookBook.Doneness.Perfect => rare == 3 ? 1 : 2,
            CookBook.Doneness.Done => rare == 3 ? 0 : 1,
            _ => 0,
        };

        private void Pull()
        {
            HerbPlant from = plant;
            Herbs.Herb herb = from.Field.Herb;
            CookBook.Doneness stage = CookBook.At(Envir.Time - since, seconds);
            int count = Yield(stage, from.Field.Rare);
            bool clean = stage == CookBook.Doneness.Perfect, tea = herb.Class == Herbs.Tea;
            if (count == 0 && from.Field.Rare == 3 && stage == CookBook.Doneness.Done && Envir.Random.Next(2) == 0) count = 1;
            if (count > 0)
            {
                if (tea) count += Herbs.InFog(player.CurrentMap.Weather);
                UserItem item = Envir.CreateFreshItem(from.Field.Item);
                item.Count = (ushort)count;
                if (!player.CanGainItem(item)) { Stop("背包满了，药还长在那里。"); return; }
                Envir.Herbs.Take(from);
                Stop(!clean ? null : tea ? "一芽一叶，采得干净！" : "连根起出，一根须都没断！");
                player.GainFound(item);
                Note(herb);
            }
            else
            {
                Envir.Herbs.Take(from);
                Stop(tea ? stage == CookBook.Doneness.Raw ? "太心急，嫩芽扯碎了。" : "手慢了，叶子捂坏了。" : stage == CookBook.Doneness.Raw ? "太心急，根断在土里了。" : "挖过了头，药碎了。");
            }
            // The juice of a poisonous one gets on the hands of whoever is clumsy.
            if (herb.Toxic >= Herbs.Poison.Poisonous && !clean)
            {
                player.ApplyPoison(new Poison { PType = PoisonType.Green, Duration = 6, TickSpeed = 1000, Value = herb.Toxic == Herbs.Poison.Deadly ? 8 : 4 }, null, true, false);
                Say($"{herb.Name}有毒，汁液沾到了手上。");
            }
        }

        private void Note(Herbs.Herb herb)
        {
            int flag = Herbs.FirstFlag + herb.Number;
            if (flag >= player.Info.Flags.Length || player.Info.Flags[flag]) return;
            player.Info.Flags[flag] = true;
            Say($"《本草》新录一味：{herb.Name}。");
            Tell();
        }

        /// <summary>The finds, a bit to each number of the book, in the one packet that carries a name.</summary>
        private void Tell()
        {
            var bits = new byte[(Globals.FlagIndexCount - Herbs.FirstFlag) / 8 + 1];
            for (int i = 0; Herbs.FirstFlag + i < player.Info.Flags.Length; i++)
                if (player.Info.Flags[Herbs.FirstFlag + i]) bits[i / 8] |= (byte)(1 << i % 8);
            player.Enqueue(new S.SetTimer { Key = BookKey + Convert.ToBase64String(bits) });
        }

        private void Stop(string why)
        {
            plant.Diggers--;
            plant = null;
            player.Enqueue(new S.ExpireTimer { Key = TimerKey });
            if (why != null) Say(why);
        }

        /// <summary>Leaves off without a word: the player is going.</summary>
        public void Leave() { if (plant != null) { plant.Diggers--; plant = null; } }

        private void Say(string text) => player.ReceiveChat(text, ChatType.Hint);
    }
}
