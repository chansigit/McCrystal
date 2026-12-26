using System.Drawing;
using Server.MirDatabase;
using Server.MirEnvir;
using S = ServerPackets;

namespace Server.MirObjects
{
    /// <summary>
    /// A player at a fire. Using firewood lights one. Meat is put on from the web client's panel, or by using
    /// it beside a fire, and using meat again takes it off. The meat stays in the bag until it is done, and
    /// the spice too, so whatever interrupts the cook costs nothing; only burning it does.
    /// </summary>
    public sealed class Cook
    {
        /// <summary>The timer the client shows while meat is on the fire.</summary>
        public const string TimerKey = "roast";
        /// <summary>
        /// How a client speaks to a fire, as it would to an NPC: [@FIRE] asks how it burns, and then there are
        /// [@FIRE ROAST meat spice], [@FIRE OFF], [@FIRE FEED wood] and [@FIRE OUT], with places in the bag.
        /// </summary>
        public const string Call = "[@FIRE";
        /// <summary>The Shape of firewood among scrolls, of a meal among potions and of a spice among materials.</summary>
        public const int FirewoodShape = 30, MealShape = 6, SpiceShape = 40, TeaShape = 8;
        /// <summary>What a full stomach lasts: twenty ordinary pieces of roast meat.</summary>
        public const int Full = 200 * 60 * 1000;

        private static Envir Envir => Envir.Main;

        private readonly PlayerObject player;
        private Campfire lit, over;
        private CookBook.Dish dish;
        private ulong meat, spice;
        private long since;
        private int seconds;

        public Cook(PlayerObject player) => this.player = player;

        public bool Busy => dish != null;
        /// <summary>What is on the fire, in a word: tea is roasted as meat is, but over a gentle fire and without spice.</summary>
        private string What => Tea ? "茶" : "肉";
        private bool Tea => dish?.Meal.Shape == TeaShape;
        /// <summary>The part of its quality tea keeps over a fire: 《茶经》 warns of leaping flames, so a hearth with no wood on it is best.</summary>
        public static double Gentle(double heat) => Math.Clamp(1.36 - 0.6 * heat, 0.7, 1);

        public static bool IsWood(ItemInfo info) => info.Type == ItemType.Scroll && info.Shape == FirewoodShape;
        public static bool IsSpice(ItemInfo info) => info.Type == ItemType.CraftingMaterial && info.Shape is SpiceShape or Herbs.Shape;

        /// <summary>Lights a fire in front of the player, or feeds the one beside them. False when nothing was burnt.</summary>
        public bool Kindle(UserItem wood)
        {
            Map map = player.CurrentMap;
            if (Campfire.Near(map, player.CurrentLocation) is { } near)
            {
                int more = Feed(near, wood);
                if (more > 0) Burn(wood, more - 1); // UseItem itself takes the last
                return more > 0;
            }
            if (Campfire.Indoors(map)) { Say("屋里不能生火，到外面去。"); return false; }
            // In front, or else on the free cell nearest to that.
            Point? free = new[] { 0, 1, 7, 2, 6, 3, 5, 4 }
                .Select(turn => Functions.PointMove(player.CurrentLocation, (MirDirection)(((int)player.Direction + turn) % 8), 1))
                .Where(cell => map.ValidPoint(cell) && !map.IsWater(cell) && !map.GetCell(cell).Objects.Any(ob => ob.Blocking || ob is SpellObject))
                .Select(cell => (Point?)cell).FirstOrDefault();
            if (free is not { } at)
            {
                Say("身边没有空地，生不了火。");
                return false;
            }
            if (!Campfire.HasRoom(map, at)) { Say("这里太窄，火堆会堵住路，换个宽敞的地方。"); return false; }
            int burn = Campfire.Burn(map.Weather);
            if (burn >= 15) { Say("雨太大了，火点不着。找个山洞躲一躲。"); return false; }
            lit?.PutOut();
            int sticks = Math.Min(Campfire.Armful, (int)wood.Count);
            lit = new Campfire(map, at, player.Info.Index);
            lit.Feed(wood.Info, sticks);
            Burn(wood, sticks - 1);
            map.AddObject(lit);
            lit.Spawned();
            Say(burn > 2 ? "火点着了，可是雨里烧不了多久。" : "火点着了，点一下火堆就能烤肉。");
            return true;
        }

        /// <summary>Puts wood on, and says how many sticks; the caller takes them out of the bag.</summary>
        private int Feed(Campfire fire, UserItem wood)
        {
            // A stick that has begun to burn still takes its room.
            int more = Math.Min(Math.Min(Campfire.Armful, (int)wood.Count), Campfire.Most - (int)((fire.Fuel + Campfire.Stick - 1) / Campfire.Stick));
            if (more < 1) { Say(fire.Hearth ? "灶里柴已经满了。" : "火堆里柴已经满了。"); return 0; }
            fire.Feed(wood.Info, more);
            Say($"你往{(fire.Hearth ? "灶" : "火")}里添了 {more} 根{wood.Info.FriendlyName}{(fire.Hearth ? "，灶火旺了起来" : "")}。");
            return more;
        }

        private void Burn(UserItem wood, int sticks)
        {
            if (sticks > 0) Spend(Array.IndexOf(player.Info.Inventory, wood), sticks);
        }

        /// <summary>Puts the player's own fire out and gives back the sticks it had not burnt.</summary>
        private void Quench(Campfire fire)
        {
            if (fire.Hearth) { Say("这是长明火，熄不了。"); return; }
            if (fire.Owner != player.Info.Index) { Say("这是别人生的火。"); return; }
            UserItem[] left = fire.Unburnt.Select(pile =>
            {
                UserItem wood = Envir.CreateFreshItem(pile.Wood);
                wood.Count = (ushort)pile.Sticks;
                return wood;
            }).ToArray();
            if (!player.CanGainItems(left)) { Say("背包满了，柴火没处放。"); return; }
            fire.PutOut();
            foreach (UserItem wood in left) player.GainItem(wood);
            Say(left.Length == 0 ? "火熄了，柴也烧完了。" : $"火熄了，收回 {string.Join("、", left.Select(w => $"{w.Count} 根{w.Info.FriendlyName}"))}。");
        }

        /// <summary>Does what a client's panel asks of a fire. False when it was not speaking to one.</summary>
        public bool Command(uint fireID, string key)
        {
            if (!key.StartsWith(Call, StringComparison.Ordinal)) return false;
            string[] words = key[Call.Length..].TrimEnd(']').Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (words.Length > 0 && words[0] == "OFF") { if (Busy) TakeOff(); return true; }
            if (Campfire.Near(player.CurrentMap, player.CurrentLocation, Campfire.Reach, fireID) is not { } fire) return true;
            switch (words.Length > 0 ? words[0] : "")
            {
                case "ROAST":
                    if (!Busy && InBag(words, 1) is { } raw) Start(fire, raw, InBag(words, 2));
                    break;
                case "FEED":
                    if (InBag(words, 1) is { } wood && IsWood(wood.Info)) Burn(wood, Feed(fire, wood));
                    break;
                case "OUT":
                    Quench(fire);
                    return true;
            }
            // How it burns, in the one packet that carries a name and two numbers.
            player.Enqueue(new S.SetTimer { Key = $"fire:{fire.ObjectID}", Type = (byte)Math.Round(fire.Heat * 100), Seconds = (int)(fire.Fuel / 1000) });
            return true;
        }

        private UserItem InBag(string[] words, int at) =>
            words.Length > at && int.TryParse(words[at], out int slot) && slot >= 0 && slot < player.Info.Inventory.Length ? player.Info.Inventory[slot] : null;

        /// <summary>Meat used from the bag: puts it on the fire near by, or takes off what is there.</summary>
        public void Use(UserItem item)
        {
            if (Busy) TakeOff();
            else if (Campfire.Near(player.CurrentMap, player.CurrentLocation) is { } fire) Start(fire, item, null);
            else Say("身边没有火。屠夫那里有长明灶，或者自己用柴火生一堆。");
        }

        private void Start(Campfire fire, UserItem item, UserItem with)
        {
            if (Envir.CookBook.For(item.Info) is not { } wanted) { Say("这个不能烤。"); return; }
            if (with != null && wanted.Meal.Shape == TeaShape) { Say("焙茶不放香料。"); return; }
            if (with != null && !IsSpice(with.Info)) return;
            if (with != null && !fire.Hearth) { Say("野外的火堆放不了香料，要到屠夫的长明灶上。"); return; }
            dish = wanted;
            over = fire;
            meat = item.UniqueID;
            spice = with?.UniqueID ?? 0;
            since = Envir.Time;
            seconds = dish.Seconds + Envir.Random.Next(5) - 2;
            player.Enqueue(new S.SetTimer { Key = TimerKey, Type = (byte)(Tea ? 1 : 0), Seconds = seconds });
            Say(Tea ? $"{item.Info.FriendlyName}下了锅，文火慢慢焙。" : $"{item.Info.FriendlyName}架到了火上，看准火候起锅。");
        }

        public void Process()
        {
            if (!Busy) return;
            if (player.Dead || over.Out || over.CurrentMap != player.CurrentMap
                || !Functions.InRange(over.CurrentLocation, player.CurrentLocation, Campfire.Reach))
                Stop(over.Out ? $"火灭了，{What}还没好。" : $"你离开了火堆，{What}没有做成。");
            else if (Find(meat) < 0 || spice != 0 && Find(spice) < 0) Stop("东西不见了，没有做成。");
            else if (CookBook.At(Envir.Time - since, seconds) == CookBook.Doneness.Burnt) Char();
        }

        private void Char()
        {
            Spend(Find(meat), 1);
            if (spice != 0) Spend(Find(spice), 1);
            Stop($"糟了，{What}{(Tea ? "焙焦" : "烤糊")}了，只能扔掉！");
        }

        private void TakeOff()
        {
            int slot = Find(meat), herb = spice == 0 ? -1 : Find(spice);
            CookBook.Doneness done = CookBook.At(Envir.Time - since, seconds);
            if (slot < 0 || spice != 0 && herb < 0) { Stop("肉或香料不见了，没有烤成。"); return; }
            if (done == CookBook.Doneness.Raw) { Stop(Tea ? "叶子还是湿的，得重新焙。" : "还是生的，得重新烤。"); return; }
            if (done == CookBook.Doneness.Burnt) { Char(); return; }

            UserItem raw = player.Info.Inventory[slot];
            ItemInfo with = herb < 0 ? null : player.Info.Inventory[herb].Info;
            bool perfect = done == CookBook.Doneness.Perfect;
            double quality = CookBook.Finish(CookBook.Quality(raw), Tea ? Gentle(over.Heat) : over.Heat, perfect, with?.Effect ?? 0, Envir.Random.Next(1001) / 1000.0);
            UserItem cooked = Envir.CreateFreshItem(dish.Meal);
            cooked.CurrentDura = (ushort)(cooked.MaxDura * quality);
            if (with != null) Season(cooked, with);
            // The last piece of a stack makes the room itself.
            if (raw.Count > 1 && !player.CanGainItem(cooked)) { Stop($"背包满了，做好的{What}没处放。"); return; }
            Spend(slot, 1);
            if (herb >= 0) Spend(herb, 1);
            player.GainItem(cooked);
            Stop($"{(perfect ? "火候正好！" : Tea ? "焙干了，火候差一点。" : "烤熟了，火候差一点。")}你得到了{(with == null ? "" : with.FriendlyName + "味的")}{cooked.Info.FriendlyName}，品质 {quality * 10:0.0}。");
        }

        /// <summary>A spice makes more of what the meat does, and has something of its own.</summary>
        public static void Season(UserItem cooked, ItemInfo with)
        {
            double quality = CookBook.Quality(cooked);
            foreach (var (stat, best) in cooked.Info.Stats.Values)
                cooked.AddedStats[stat] = CookBook.Share((int)Math.Round(best * CookBook.Zest(with.Effect)), quality) - CookBook.Share(best, quality);
            foreach (var (stat, best) in with.Stats.Values) cooked.AddedStats[stat] += CookBook.Share(best, quality);
        }

        /// <summary>
        /// Eats a meal; false when there is no room for it. What is in the stomach lasts as long as all of it
        /// together, and does what its pieces do on average, by the time each lasts.
        /// </summary>
        public bool Eat(UserItem item)
        {
            double quality = CookBook.Quality(item);
            long lasts = Math.Max(Settings.Minute, (long)(Envir.CookBook.Minutes(item.Info) * quality * Settings.Minute));
            player.HasBuff(BuffType.WonderDrug, out Buff before);
            long left = before is { FlagForRemoval: false } ? Math.Max(0, before.ExpireTime) : 0;
            if (left + lasts / 2 > Full) { Say("你已经吃饱了，再也吃不下了。"); return false; }

            // Values: the last piece eaten, its quality in hundredths, the seconds of a full stomach, and then each
            // stat and its average in hundredths, which would drift if it were kept as the whole numbers in Stats.
            var average = new SortedDictionary<Stat, double>();
            if (left > 0 && before.Values is { Length: > 3 } was)
                for (int i = 3; i + 1 < was.Length; i += 2) average[(Stat)was[i]] = was[i + 1] * (double)left / (left + lasts);
            void Add(Stat stat, int value) => average[stat] = average.GetValueOrDefault(stat) + value * 100.0 * lasts / (left + lasts);
            foreach (var (stat, best) in item.Info.Stats.Values) Add(stat, CookBook.Share(best, quality));
            foreach (var (stat, more) in item.AddedStats.Values) Add(stat, more);

            var values = new List<int> { item.Info.Index, (int)Math.Round(quality * 100), Full / 1000 };
            var stats = new Stats();
            foreach (var (stat, sum) in average)
            {
                values.Add((int)stat);
                values.Add((int)Math.Round(sum));
                stats[stat] = (int)Math.Floor(sum / 100 + 0.5);
            }
            if (before != null)
            {
                // AddBuff lengthens the one that is there, so that one starts again.
                before.Stats = stats;
                before.ExpireTime = 0;
                before.FlagForRemoval = false;
            }
            player.AddBuff(BuffType.WonderDrug, player, (int)Math.Min(Full, left + lasts), stats, true, false, values.ToArray());
            return true;
        }

        /// <summary>Drinks a tea; false when the last cup is still at its height. Another tea takes the place of it.</summary>
        public bool Drink(UserItem item)
        {
            double quality = CookBook.Quality(item);
            int lasts = (int)Math.Max(Settings.Minute, Envir.CookBook.Minutes(item.Info) * quality * Settings.Minute);
            var stats = new Stats();
            foreach (var (stat, best) in item.Info.Stats.Values) stats[stat] = CookBook.Share(best, quality);
            if (player.HasBuff(BuffType.General, out Buff before) && !before.FlagForRemoval)
            {
                if (before.Values is { Length: > 0 } was && was[0] == item.Info.Index && before.ExpireTime > lasts / 2) { Say("茶劲正足，过一会儿再喝。"); return false; }
                before.Stats = stats;
                before.ExpireTime = lasts;
            }
            player.AddBuff(BuffType.General, player, lasts, stats, true, false, item.Info.Index, (int)Math.Round(quality * 100));
            Say($"一碗{item.Info.FriendlyName}下去，神清气爽。");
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
            dish = null;
            over = null;
            spice = 0;
            player.Enqueue(new S.ExpireTimer { Key = TimerKey });
            Say(why);
        }

        private void Say(string text) => player.ReceiveChat(text, ChatType.Hint);
    }
}
