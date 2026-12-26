using Server.MirDatabase;

namespace Mir176Import;

/// <summary>
/// What this pack has that 1.76 did not: firewood, roast meat and the white deer. It comes after
/// everything that is imported, so no imported number moves. Envir/Cooking.txt has the recipes.
/// </summary>
public static class Extras
{
    public const string Firewood = "柴火", Axe = "伐木斧", RareMeat = "白鹿肉", RareDeer = "白鹿";

    // Icon, price, best quality, and what the best of it does: how much faster HP and MP come back
    // (in tenths of the usual rate) and the weight it lets one carry on top. A piece of lower quality
    // does its share of that. How long it lasts is in Envir/Cooking.txt.
    private sealed record Meal(string Name, ushort Icon, uint Price, ushort Quality, int Recovery, int Weight);
    private static readonly Meal[] Meals =
    {
        new("烤鸡肉", 13, 120, 4000, 4, 8), new("烤肉", 5, 250, 10000, 7, 15), new("烤白鹿肉", 528, 3000, 10000, 12, 30),
    };

    // Every spice makes more of what the meat does, a rare one more yet. This is what each has of its own. Those a
    // butcher sells help one thing along; only the rare ones, which monsters drop, touch a fight, and only a little.
    private sealed record Spice(string Name, bool Rare, params (Stat Stat, int Value)[] Gives);
    private static readonly Spice[] Spices =
    {
        new("粗盐", false), new("辣椒", false, (Stat.HealthRecovery, 3)), new("薄荷", false, (Stat.SpellRecovery, 3)),
        new("花椒", false, (Stat.BagWeight, 10)),
        new("孜然", true, (Stat.MaxDC, 3)), new("藏红花", true, (Stat.MaxMC, 3)), new("灵芝粉", true, (Stat.MaxSC, 3)),
        new("麝香", true, (Stat.MaxAC, 2), (Stat.MaxMAC, 2)),
    };
    private static readonly (string Spice, string Monster, int OneIn)[] SpiceDrops =
    {
        ("孜然", "盔甲虫", 150), ("孜然", "多角虫", 150), ("孜然", "沙虫", 100), ("孜然", "半兽勇士", 40),
        ("藏红花", "红蛇", 150), ("藏红花", "虎蛇", 150), ("藏红花", "花吻蜘蛛", 60), ("藏红花", "牛魔法师", 40),
        ("灵芝粉", "食人花", 100), ("灵芝粉", "森林雪人", 100), ("灵芝粉", "尸王", 3), ("灵芝粉", "千年树妖", 2),
        ("麝香", "鹿", 100), ("麝香", "狼", 100), ("麝香", "祖玛卫士", 80),
    };

    private static readonly (string Name, string Tea, uint Price, (Stat, int)[] Does)[] Teas =
    {
        ("蒙顶", "蒙顶茶", 1500, new[] { (Stat.Accuracy, 2) }), ("阳羡", "阳羡茶", 1500, new[] { (Stat.Agility, 2) }),
        ("仙茗", "瀑布仙茗", 1500, new[] { (Stat.SpellRecovery, 5) }), ("紫笋", "紫笋茶", 6000, new[] { (Stat.Accuracy, 2), (Stat.Agility, 2), (Stat.SpellRecovery, 4) }),
    };

    public static void AddDrops(List<DropStage.Script> drops)
    {
        foreach (var (spice, monster, oneIn) in SpiceDrops)
        {
            int at = drops.FindIndex(d => d.Path == monster + ".txt");
            if (at < 0) throw new InvalidDataException($"no drops for {monster}");
            string newline = drops[at].Text.Contains("\r\n") ? "\r\n" : "\n";
            drops[at] = drops[at] with { Text = drops[at].Text.TrimEnd() + newline + $"1/{oneIn} {spice}" + newline };
        }
    }

    public static void AddItems(List<ItemInfo> items)
    {
        void Add(ItemInfo item)
        {
            item.Index = items.Max(i => i.Index) + 1;
            items.Add(item);
        }

        Add(new ItemInfo { Name = Firewood, Type = ItemType.Scroll, Shape = 30, Image = 368, Weight = 1, Price = 10, StackSize = 50 });
        Add(new ItemInfo { Name = RareMeat, Type = ItemType.Meat, Image = 1, Weight = 3, Durability = 10000, Price = 1000 });
        foreach (var meal in Meals)
        {
            var item = new ItemInfo
            {
                Name = meal.Name, Type = ItemType.Potion, Shape = 6, Image = meal.Icon, Weight = 1,
                Durability = meal.Quality, Price = meal.Price,
            };
            item.Stats[Stat.HealthRecovery] = item.Stats[Stat.SpellRecovery] = meal.Recovery;
            item.Stats[Stat.BagWeight] = meal.Weight;
            Add(item);
        }

        // The better wood comes from trees; Effect is its grade.
        Add(new ItemInfo { Name = "硬木", Type = ItemType.Scroll, Shape = 30, Effect = 1, Image = 368, Weight = 1, Price = 40, StackSize = 50 });
        Add(new ItemInfo { Name = "果木", Type = ItemType.Scroll, Shape = 30, Effect = 2, Image = 368, Weight = 1, Price = 150, StackSize = 50 });

        var model = items.Single(i => i.Name == "青铜斧");
        var axe = new ItemInfo
        {
            Name = Axe, Type = ItemType.Weapon, Shape = model.Shape, Image = model.Image, Effect = 50, Weight = 10, Durability = 12000,
            Price = 500, RequiredType = RequiredType.Level, RequiredAmount = 1, RequiredClass = model.RequiredClass, RequiredGender = model.RequiredGender,
        };
        axe.Stats[Stat.MaxDC] = 4;
        Add(axe);
        model.Effect = 50; // the bronze one cuts as well

        foreach (var spice in Spices)
        {
            var item = new ItemInfo
            {
                Name = spice.Name, Type = ItemType.CraftingMaterial, Shape = 40, Effect = (byte)(spice.Rare ? 2 : 1),
                Image = 1, Weight = 1, Price = spice.Rare ? 2000u : 200u, StackSize = 20,
            };
            item.Image = items.Single(i => i.Name == "灰色药粉(少量)").Image;
            foreach (var (stat, value) in spice.Gives) item.Stats[stat] = value;
            Add(item);
        }

        // What the cats carry (Envir/Carried.txt), for the farming to come: weapons, so that a weapon shop
        // buys them, and Effect says which tool it is.
        var pickaxe = items.Single(i => i.Name == "鹤嘴锄");
        foreach (var (name, effect, most) in new[] { ("钩", (byte)51, 5), ("钉耙", (byte)52, 6) })
        {
            var tool = new ItemInfo
            {
                Name = name, Type = ItemType.Weapon, Shape = pickaxe.Shape, Image = pickaxe.Image, Effect = effect, Weight = 8, Durability = 10000,
                Price = 300, RequiredType = RequiredType.Level, RequiredAmount = 1, RequiredClass = pickaxe.RequiredClass, RequiredGender = pickaxe.RequiredGender,
            };
            tool.Stats[Stat.MaxDC] = most;
            Add(tool);
        }
    }

    /// <summary>
    /// The herbs that grow in Envir/Herbs.txt, what a snake has in it, and who buys them. A herb does to roast meat what the
    /// book says of its taste, a little; a rare one touches a fight, by whether it warms or cools. Poisonous ones
    /// (Shape 42) are not for eating. New herbs come at the end, so that no number of an item moves.
    /// </summary>
    public static void AddHerbs(List<ItemInfo> items, List<NPCInfo> npcs, List<NpcStage.Script> scripts, List<MapInfo> maps, string envir)
    {
        var powder = items.Single(i => i.Name == "灰色药粉(少量)");
        void Add(ItemInfo item)
        {
            if (items.Any(i => i.Name == item.Name)) throw new InvalidDataException($"{item.Name}: there is one already");
            item.Index = items.Max(i => i.Index) + 1;
            item.Type = ItemType.CraftingMaterial;
            item.Image = powder.Image;
            item.Weight = 1;
            item.StackSize = 20;
            items.Add(item);
        }

        var gall = new ItemInfo { Name = "蛇胆", Shape = 40, Effect = 1, Price = 600 };
        gall.Stats[Stat.Accuracy] = 1;
        gall.Stats[Stat.MaxMAC] = 1;
        Add(gall);

        var book = Server.MirEnvir.Herbs.Read(File.ReadLines(Path.Combine(envir, "Herbal.txt"))).ToDictionary(h => h.Name);
        void AddField(bool heights)
        {
            foreach (string line in File.ReadLines(Path.Combine(envir, "Herbs.txt")))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length != 7 || p[0].StartsWith(';') || p[3].Contains(',') || p[3] == "峰" != heights || items.Any(i => i.Name == p[0])) continue;
                var herb = book[p[0]];
                int rare = int.Parse(p[5]);
                bool toxic = herb.Toxic >= Server.MirEnvir.Herbs.Poison.Poisonous;
                var item = new ItemInfo
                {
                    Name = herb.Name, Shape = (short)(toxic ? 42 : Server.MirEnvir.Herbs.Shape), Effect = (byte)(rare == 3 ? 2 : 1),
                    Price = (uint)((rare == 1 ? 120 : rare == 2 ? 400 : heights ? 6000 : 3000) * (toxic ? 1.5 : 1)),
                };
                var (stat, value) = (herb.Tastes + " ")[0] switch
                {
                    '甘' => (Stat.HealthRecovery, 2), '辛' => (Stat.SpellRecovery, 2), '酸' => (Stat.MaxAC, 1), '苦' => (Stat.MaxMAC, 1), _ => (Stat.BagWeight, 8),
                };
                if (!toxic) item.Stats[stat] = rare == 1 ? value : value + 1;
                if (!toxic && rare == 3) item.Stats["热温暖".Any(herb.Warmth.Contains) ? Stat.MaxDC : "寒凉冷".Any(herb.Warmth.Contains) ? Stat.MaxMC : Stat.MaxSC] = heights ? 4 : 3;
                Add(item);
            }
        }
        AddField(false);

        // Those that were made safe, and then the medicines (Envir/Medicines.txt), worth a little more than what is in them.
        foreach (var raw in items.Where(i => i.Type == ItemType.CraftingMaterial && i.Shape == Server.MirEnvir.Medicines.RawShape).ToList())
            Add(new ItemInfo { Name = Server.MirEnvir.Medicines.Treated + raw.Name, Shape = Server.MirEnvir.Medicines.TreatedShape, Effect = raw.Effect, Price = raw.Price * 3 / 2 });
        foreach (var line in Server.MirEnvir.Medicines.Read(File.ReadLines(Path.Combine(envir, "Medicines.txt"))))
        {
            var medicine = new ItemInfo
            {
                Name = line.Name, Shape = line.Shape, Durability = line.Minutes,
                Price = (uint)(line.Herbs.Sum(h => items.Single(i => i.Name == h).Price) * 6 / 10),
            };
            foreach (var (what, much) in line.Does)
                if (what == "Cure") medicine.Effect = 1;
                else medicine.Stats[Enum.Parse<Stat>(what)] = much;
            Add(medicine);
            medicine.Type = ItemType.Potion;
            medicine.StackSize = 10;
        }

        const string script = "Herbalist";
        scripts.Add(new NpcStage.Script(script + ".txt", string.Join("\n",
            "[@MAIN]", "难得有人走到这么深的地方来。这谷里毒蛇多，好药也多，《本草》里有的，这儿多半都长。", "你采了来，我都收。", " ",
            "<炼药/@brew>", "<卖药材/@sell>", "<怎么采药/@how>", "<怎么炼药/@pot>", "<什么药长在哪里/@where>", "<离开/@exit>", "",
            "[@sell]", "拿来我看看成色。", " <返回/@main>", "",
            "[@how]", "走到药跟前点它一下，就动手挖。", "条子走到金色那一段再点一下，连根起出，能得两份；", "早了断根，晚了挖碎。挖的时候别走开，也别让蛇咬着。",
            "有毒的草要格外小心，手一歪汁液就沾上了。", "采到没见过的，会记进你的《本草》，点右下角的叶子能看。", "没毒的草药，拿到长明灶上当香料烤肉，滋补得很。", " <返回/@main>", "",
            "[@pot]", "带毒的草，附子、半夏这些，先单独下炉炮制，去了毒才好用。", "没毒的，两味到四味一起下罐。凑对了就是一张方子，", "凑错了成药渣，不过贵重的那味我替你捞回来。",
            "火候跟烤肉一个道理：金色那一段起罐，能得两份。", "方子我记得几句口诀，药炉边上都写着，你自己悟。", "记住一条：半夏和附子不能同罐！", " <返回/@main>", "",
            "[@where]", "菖蒲、泽泻、香蒲离不开水，黄连、石斛长在崖脚，", "何首乌、五味子绕着大树，黄精、人参藏在深林子里。",
            "人参要等起雾，天麻、石斛要等下雨，牡丹爱晴天，", "曼陀罗和钩吻夜里才看得见。", "雪莲、冬虫夏草、灵芝，都在没有路的雪峰上，会轻功的才采得着。", "茶树不在这儿，在盟重、沃玛森林、封魔谷、苍月岛的角落里。", "采了鲜叶，到长明灶上文火慢焙，别添柴。", "越是稀罕的，边上越有蛇守着。蛇胆也是好东西，", "打死了蛇别忘了挖一挖。", " <返回/@main>", "",
            "[TYPES]", "16", "13", "")));
        npcs.Add(new NPCInfo
        {
            Index = npcs.Count + 1, FileName = script, Name = "白景琦", MapIndex = maps.Single(m => m.FileName == "2").Index,
            Location = new System.Drawing.Point(72, 294), Image = 3, ShowOnBigMap = true, Rate = 100,
        });
        // Those of the heights came later than the medicines, and so do their numbers.
        AddField(true);
        // Teas: the leaves as they are picked, and what they are when they are roasted (Envir/Cooking.txt).
        foreach (var (name, tea, price, does) in Teas)
        {
            Add(new ItemInfo { Name = Server.MirEnvir.Herbs.Fresh + name, Shape = 44, Effect = 1, Price = price / 3 });
            var cup = new ItemInfo { Name = tea, Shape = 8, Durability = 10000, Price = price };
            foreach (var (stat, much) in does) cup.Stats[stat] = much;
            Add(cup);
            cup.Type = ItemType.Potion;
            cup.StackSize = 1;
        }
        // The way out to sea, on the beach that Tools/MapArt/valley.py lays in the south-west.
        NpcStage.AddBoatman(scripts, npcs, "2", maps.Single(m => m.FileName == "2").Index, 37, 386, 28, 390);
        // Two routes touch 沃玛森林, so one must be able to put out again there. He stands by the shops of the village.
        NpcStage.AddBoatman(scripts, npcs, "1", maps.Single(m => m.FileName == "1").Index, 316, 84, 408, 75);
        // And one on the river of 比奇省, west of the wooden bridge.
        NpcStage.AddBoatman(scripts, npcs, "0", maps.Single(m => m.FileName == "0").Index, 340, 500, 351, 498);
    }

    /// <summary>The butchers sell wood, an axe and plain spices and tell how to roast; the grocers sell wood and axes.</summary>
    public static void AddToShops(List<NpcStage.Script> scripts)
    {
        for (int i = 0; i < scripts.Count; i++)
        {
            string text = scripts[i].Text, newline = text.Contains("\r\n") ? "\r\n" : "\n";
            int trade = text.IndexOf("[TRADE]", StringComparison.Ordinal);
            // 1.76 names its butchers 1?me and its grocers 7?st; one more keeps shop in 祖玛阁.
            if (trade >= 0 && System.Text.RegularExpressions.Regex.IsMatch(scripts[i].Path, "^(7.st-|4Edu-D5063)") && text.Contains("[@buy]"))
            {
                int after = trade + "[TRADE]".Length;
                scripts[i] = scripts[i] with { Text = text[..after] + newline + Firewood + newline + Axe + text[after..] };
                continue;
            }
            if (!System.Text.RegularExpressions.Regex.IsMatch(scripts[i].Path, "^1.me-")) continue;
            bool buys = text.Contains("[@buy]");
            string links = (buys ? "" : "<买/@buy>柴火和香料" + newline) + "<怎么烤肉/@roast>" + newline;
            int at = text.IndexOf("<退出/@exit>", StringComparison.Ordinal);
            if (at < 0 || trade < at) throw new InvalidDataException($"{scripts[i].Path}: not the butcher's script it was");
            string pages = string.Join(newline,
                "[@roast]", "我旁边的长明灶随便用，不收钱。点一下灶台，", "挑块生肉就能开烤，火候条走到金色那一段起锅最好；",
                "早了是生的，晚了就烤糊了，只能扔掉。", "灶火不旺，自己添点柴就旺了，还能放香料，吃了更来劲。",
                "想要好肉，自己到野外生火：双击柴火就行，", "硬木比柴火旺，果木最旺。拿把伐木斧去砍树就有。",
                " <说说香料/@spice>", " <返回/@main>", "",
                "[@spice]", "粗盐提味，辣椒回血快，薄荷回蓝快，花椒长力气。", "这些我这儿都有。还有几样稀罕的，得从怪物身上找：",
                "沙漠虫子身上的孜然，蛇和蜘蛛窝里的藏红花，", "树妖和僵尸那里的灵芝粉，鹿和狼身上的麝香。",
                "听说林子里还有白鹿，它的肉才叫好…", " <返回/@main>", "", "");
            if (!buys) pages += string.Join(newline, "[@buy]", "柴火要干的才好烧。", " <返回/@main>", "", "");
            string goods = string.Join(newline, new[] { Firewood, Axe }.Concat(Spices.Where(s => !s.Rare).Select(s => s.Name)));
            text = text[..at] + links + text[at..trade] + pages + "[TRADE]" + newline + goods + text[(trade + "[TRADE]".Length)..];
            scripts[i] = scripts[i] with { Text = text };
        }
    }

    /// <summary>The tailors who sell clothes recut them for the other gender (Server/MirObjects/Tailor.cs).</summary>
    public static void AddTailoring(List<NpcStage.Script> scripts, List<ItemInfo> items)
    {
        foreach (var armour in items.Where(i => i.Type == ItemType.Armour))
            if (Server.MirObjects.Tailor.Twin(Server.MirObjects.Tailor.Twin(armour, items), items) != armour)
                throw new InvalidDataException($"{armour.Name}: no twin in the other cut");
        for (int i = 0; i < scripts.Count; i++)
        {
            string text = scripts[i].Text, newline = text.Contains("\r\n") ? "\r\n" : "\n";
            if (!System.Text.RegularExpressions.Regex.IsMatch(scripts[i].Path, "^3.dr-") || !text.Contains("[@buy]")) continue; // the rest only mend
            var leave = System.Text.RegularExpressions.Regex.Match(text, "^ *<[^/\r\n]+/@exit>", System.Text.RegularExpressions.RegexOptions.Multiline);
            int trade = text.IndexOf("[TRADE]", StringComparison.Ordinal);
            if (!leave.Success || trade < leave.Index) throw new InvalidDataException($"{scripts[i].Path}: not the tailor's script it was");
            string pages = string.Join(newline,
                "[@recut]", "#IF", "CHECKRECUT", "#SAY",
                "男装改女装，女装改男装，我都会。", "你身上穿的是<$ARMOUR>，", "可以改成<$RECUT>，", "属性和持久都不变，工钱<$RECUTPRICE>金币。",
                " <改吧/@recut1>", " <返回/@main>",
                "#ELSESAY", "把要改的衣服穿在身上，我才好量尺寸。", " <返回/@main>", "",
                "[@recut1]", "#IF", "CHECKRECUT", "CHECKGOLD >= <$RECUTPRICE>", "#ACT", "RECUT", "#SAY", "改好了，看看合不合身？",
                " <再改回去/@recut>", " <返回/@main>", "#ELSESAY", "你带的金币不够啊。", " <返回/@main>", "", "");
            text = text[..leave.Index] + " <改男女款/@recut>  衣服" + newline + text[leave.Index..trade] + pages + text[trade..];
            scripts[i] = scripts[i] with { Text = text };
        }
    }

    /// <summary>White deer among three of the herds of 比奇省. One that is killed comes back in two to four hours.</summary>
    public static void AddCamp(List<MonsterInfo> monsters, List<MapInfo> maps, ref int respawns)
    {
        // The herbalist lives deep in the west of the valley, by the great pool, and two archers keep the snakes off. His hearth is in Envir/Hearths.txt.
        var valley = maps.Single(m => m.FileName == "2");
        foreach (var (x, y) in new[] { (69, 293), (75, 292) })
            valley.Respawns.Add(new RespawnInfo
            {
                MonsterIndex = monsters.Single(m => m.Name == "弓箭守卫").Index, Location = new System.Drawing.Point(x, y), Count = 1,
                Direction = 4, Delay = 1, RespawnIndex = ++respawns,
            });
    }

    public static void AddDeer(List<MonsterInfo> monsters, List<DropStage.Script> drops, List<MapInfo> maps, ref int respawns)
    {
        var deer = monsters.Single(m => m.Name == "鹿");
        var rare = new MonsterInfo
        {
            Index = monsters.Max(m => m.Index) + 1, Name = RareDeer, Image = deer.Image, AI = deer.AI, Effect = 1,
            Level = 20, CoolEye = deer.CoolEye, ViewRange = 9, Experience = 200, AttackSpeed = deer.AttackSpeed,
            MoveSpeed = 800, CanTame = false, CanPush = true,
        };
        foreach (var (stat, value) in deer.Stats.Values) rare.Stats[stat] = value;
        rare.Stats[Stat.HP] = 160;
        monsters.Add(rare);
        drops.Add(new DropStage.Script(RareDeer + ".txt", string.Join(Environment.NewLine,
            $"1/1 {RareMeat}", $"1/1 {RareMeat}", $"1/2 {RareMeat}", "1/1 麝香", "1/5 鹿血", "1/10 鹿茸", "")));

        var home = maps.Single(m => m.FileName == "0");
        var herds = home.Respawns.Where(r => r.MonsterIndex == deer.Index).ToList();
        foreach (int i in new[] { 0, 3, 6 })
            home.Respawns.Add(new RespawnInfo
            {
                MonsterIndex = rare.Index, Location = herds[i].Location, Spread = herds[i].Spread, Count = 1,
                Delay = 180, RandomDelay = 60, RespawnIndex = ++respawns,
            });
    }
}
