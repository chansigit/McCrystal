using System.Drawing;
using Server.ContentPacks;
using Server.MirDatabase;
using Server.MirObjects;
using S = ServerPackets;

var tests = new (string Name, Action Run)[]
{
    ("Admin action queue drains in order and survives failures", AdminChecks.ActionQueueDrainsInOrder),
    ("Admin action runner reports success and failure", AdminChecks.ActionRunnerReturnsResult),
    ("Admin action runner times out without the game loop", AdminChecks.ActionRunnerTimesOut),
    ("Admin action runner hides internal errors", AdminChecks.ActionRunnerLogsInternalErrors),
    ("Admin log buffer keeps the last lines", AdminChecks.LogBufferKeepsLastLines),
    ("Admin account search matches id and character", AdminChecks.AccountSearchMatchesIdAndCharacter),
    ("Admin account detail lists inventory", AdminChecks.AccountDetailListsInventory),
    ("Admin database search filters by name", AdminChecks.DatabaseSearchFiltersByName),
    ("Admin statistics count characters and gold", AdminChecks.StatisticsCountCharactersAndGold),
    ("Admin overview reports pack and counts", AdminChecks.OverviewReportsPackAndCounts),
    ("Admin password reset rehashes with the account salt", AdminChecks.ResetPasswordRehashes),
    ("Admin toggles the account admin flag", AdminChecks.ToggleAdminFlag),
    ("Admin online actions reject unknown players", AdminChecks.OnlineActionsRejectUnknownPlayer),
    ("Admin HTTP requires login", AdminChecks.HttpRequiresLogin),
    ("Admin HTTP rejects actions without login", AdminChecks.HttpRejectsActionsWithoutLogin),
    ("Admin HTTP guard is case-insensitive", AdminChecks.HttpGuardIsCaseInsensitive),
    ("Content packs resolve gameplay separately from runtime state", ContentPackPaths),
    ("Content packs reject a mismatched database schema", ContentPackSchema),
    ("Content pack reports serialize stable JSON", ContentPackReportJson),
    ("Script MOVE lines are read the way the NPC parser reads them", ScriptMoveReading),
    ("Classic map headers report dimensions and format", ClassicMapInspection),
    ("Titled classic maps use 12-byte cells", TitledClassicMapInspection),
    ("A 12-byte cell gives up its door from byte 6", ClassicMapDoors),
    ("C# map headers enforce their version", CSharpMapInspection),
    ("Truncated map data is rejected", TruncatedMapInspection),
    ("Windows drop paths and nested inserts resolve on the host platform", DropPaths),
    ("Compressed goods round trip and following packet", CompressedRoundTrip),
    ("Compressed goods validates the complete gzip trailer", CompressedTrailer),
    ("Invalid frame lengths are rejected", InvalidLengths),
    ("Incomplete frames remain buffered", IncompleteFrames),
    ("Full inventory accepts items into existing stacks", ExistingStacks),
    ("Overflowing stack needs only one free slot", OverflowStack),
    ("Incoming stacks share new slots without overbooking", IncomingStacks),
    ("Capacity checks do not mutate items", CapacityDoesNotMutate),
    ("Capacity matches actual AddItem across 500 inventories", CapacityMatchesInsertion),
    ("Trade deposits require a reciprocal partner", InvalidTradeDeposit),
    ("Trade gold rejects overflow without changing balances", TradeGoldOverflow),
    ("Trade gold accepts the exact maximum", TradeGoldMaximum),
    ("Teleport lands on the farthest free cell before a wall", TeleportLanding),
    ("Superman takes no poison", SupermanPoison),
    ("A pond is not the sea", SeaReaches),
    ("The wind is the same as in the browser", SameWind),
    ("Players behind the gateway are not banned for one another", GatewayIsNotBanned),
    ("The lottery pays as in 1.76, and less than a ticket costs", LotteryPays),
    ("A boat goes under a bridge but not over a corner of the bank", UnderBridges),
    ("Pets are brought along when left behind", PetsKeepUp),
    ("The divine beast fights with the strength of its second body", RousedBeast),
    ("Town guards strike pets where the pack has them do so", GuardsAndPets),
    ("The railway keeps its timetable", Trains),
    ("Weather sets in lightly, and is told once", WeatherChanges),
    ("Meat goes from raw to burnt, and recipes name real items", Cooking),
    ("Herbs are in the book, come up in their weather and are pulled at the right moment", HerbsGrow),
    ("Herbs make medicines, and a medicine lasts no longer than it should", Medicines),
    ("A stomach fills up slowly, and averages what is in it", Meals),
    ("A fire is as hot as its wood, and a tree has only so much of it", FiresAndWood),
    ("A leap clears what is ahead and costs by it, and a sprint costs more the longer it goes", Leaps),
    ("A body gives up what it carried once", CatTools),
    ("A tailor knows the same armour in the other cut", Recuts)
};

int failed = 0;
foreach (var test in tests)
{
    try
    {
        test.Run();
        Console.WriteLine($"PASS {test.Name}");
    }
    catch (Exception ex)
    {
        failed++;
        Console.WriteLine($"FAIL {test.Name}: {ex.Message}");
    }
}
Console.WriteLine($"{tests.Length - failed}/{tests.Length} passed");
return failed == 0 ? 0 : 1;

static void Check(bool condition)
{
    if (!condition) throw new Exception("Assertion failed");
}

static void ContentPackPaths()
{
    string root = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
    try
    {
        var packRoot = Path.Combine(root, "packs", "test");
        Directory.CreateDirectory(Path.Combine(packRoot, "Configs"));
        Directory.CreateDirectory(Path.Combine(packRoot, "Envir"));
        Directory.CreateDirectory(Path.Combine(packRoot, "Maps"));
        using (var writer = new BinaryWriter(File.Create(Path.Combine(packRoot, "Server.MirDB")))) writer.Write(117);
        File.WriteAllText(Path.Combine(packRoot, "pack.yaml"), """
            id: test-pack
            name: Test Pack
            version: 1.2.3
            engine: crystal
            databaseSchema: 117
            locale: en-US
            paths:
              configs: Configs
              envir: Envir
              maps: Maps
              database: Server.MirDB
            """);

        var pack = ContentPack.Load("test", "state", root);
        pack.ValidateOrThrow(60, 117);
        Check(pack.Manifest.Id == "test-pack");
        Check(pack.ConfigPath == Path.Combine(packRoot, "Configs"));
        Check(pack.StateRoot == Path.Combine(root, "state"));
        Check(pack.DatabasePath != Path.Combine(pack.StateRoot, "Server.MirDB"));
    }
    finally
    {
        Directory.Delete(root, true);
    }
}

static void ContentPackSchema()
{
    string root = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
    try
    {
        Directory.CreateDirectory(Path.Combine(root, "Configs"));
        Directory.CreateDirectory(Path.Combine(root, "Envir"));
        Directory.CreateDirectory(Path.Combine(root, "Maps"));
        using (var writer = new BinaryWriter(File.Create(Path.Combine(root, "Server.MirDB")))) writer.Write(116);
        File.WriteAllText(Path.Combine(root, "pack.yaml"), """
            id: wrong-schema
            version: 1.0.0
            databaseSchema: 117
            """);

        var pack = ContentPack.Load(Path.Combine(root, "pack.yaml"), workingDirectory: root);
        InvalidData(() => pack.ValidateOrThrow(60, 117));
    }
    finally
    {
        Directory.Delete(root, true);
    }
}

static void ContentPackReportJson()
{
    string path = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"), "report.json");
    try
    {
        var report = new ContentPackReport { PackId = "test", PackVersion = "1" };
        report.Inventory["database.items"] = 2;
        report.Issues.Add(new ContentPackIssue
        {
            Severity = ContentIssueSeverity.Error,
            Code = "TEST_ERROR",
            Message = "Test"
        });
        report.WriteJson(path);
        var json = File.ReadAllText(path);
        Check(json.Contains("\"packId\": \"test\""));
        Check(json.Contains("\"severity\": \"Error\""));
        Check(json.Contains("\"errorCount\": 1"));
    }
    finally
    {
        if (File.Exists(path)) File.Delete(path);
        var directory = Path.GetDirectoryName(path);
        if (Directory.Exists(directory)) Directory.Delete(directory);
    }
}

static void ScriptMoveReading()
{
    static List<(string Map, int X, int Y)> Read(params string[] lines)
        => ContentPackInspector.ScriptMoves(lines).ToList();

    // A four-token MOVE inside #ACT is the only form carrying a destination worth checking.
    var full = Read("[@h2]", "#IF", "#ACT", "MOVE H001 73 67");
    Check(full.Count == 1 && full[0] == ("H001", 73, 67));
    // Tabs separate as well as spaces, and 1.76's scripts use both.
    Check(Read("#ACT", "\tmove\tD2012\t12\t30\t").Single() == ("D2012", 12, 30));
    Check(Read("#ELSEACT", "MOVE 3 100 100").Single() == ("3", 100, 100));

    // NPCSegment reads coordinates only from parts.Length > 3, so a short MOVE is a random
    // landing, and so is a zero on either axis -- both go through TeleportRandom, which finds
    // its own cell. Reporting 0,0 as a blocked destination would be a false error.
    Check(Read("#ACT", "MOVE H001").Single() == ("H001", 0, 0));
    Check(Read("#ACT", "MOVE H001 0 67").Single() == ("H001", 0, 67));
    Check(Read("#ACT", "MOVE H001 abc 67").Single() == ("H001", 0, 0));

    // Only #ACT and #ELSEACT hold commands. #SAY holds prose, and the classic pack's own
    // Peddlar says "move to another place on that floor", which is not a teleport to a map
    // called "to". This exact line was a false error before the sections were honoured.
    Check(Read("#SAY", "move to another place on that floor by using the RT.").Count == 0);
    Check(Read("#IF", "MOVE H001 1 1").Count == 0);
    // A page header returns to the default say section.
    Check(Read("#ACT", "MOVE H001 1 1", "[@next]", "MOVE H002 2 2").Single() == ("H001", 1, 1));
    // Comments and blanks are skipped, and a command whose name merely starts with MOVE is not one.
    Check(Read("#ACT", ";MOVE H001 1 1", "", "MOVEMENT H001 1 1", "INSTANCEMOVE H001 1 1 1", "MOVE").Count == 0);
}

static void ClassicMapInspection()
{
    var bytes = new byte[52 + 2 * 3 * 12];
    BitConverter.GetBytes((short)2).CopyTo(bytes, 0);
    BitConverter.GetBytes((short)3).CopyTo(bytes, 2);

    var result = MapFileInspector.Inspect(bytes, bytes.Length);

    Check(result.IsValid);
    Check(result.Format == "OldSchool");
    Check(result.Width == 2 && result.Height == 3);
    Check(result.RequiredBytes == bytes.Length);
}

static void TitledClassicMapInspection()
{
    var bytes = new byte[52 + 2 * 3 * 12];
    BitConverter.GetBytes((short)2).CopyTo(bytes, 0);
    BitConverter.GetBytes((short)3).CopyTo(bytes, 2);
    bytes[4] = 0x0F;
    "Legend of mir\r\n"u8.CopyTo(bytes.AsSpan(5));

    var result = MapFileInspector.Inspect(bytes, bytes.Length);

    Check(result.IsValid);
    Check(result.Format == "OldSchool");
    Check(result.RequiredBytes == bytes.Length);
}

static void ClassicMapDoors()
{
    // Cell (1, 2) holds door 33 with the flag bit set, and cell (0, 1) an animated front tile.
    var bytes = new byte[52 + 2 * 3 * 12];
    BitConverter.GetBytes((short)2).CopyTo(bytes, 0);
    BitConverter.GetBytes((short)3).CopyTo(bytes, 2);
    int Cell(int x, int y) => 52 + (x * 3 + y) * 12;
    bytes[Cell(1, 2) + 6] = 33 | 0x80;
    bytes[Cell(1, 2) + 7] = 13;
    bytes[Cell(0, 1) + 8] = 4;
    bytes[Cell(1, 0) + 11] = 105;

    var map = (Server.MirEnvir.Map)System.Runtime.CompilerServices.RuntimeHelpers
        .GetUninitializedObject(typeof(Server.MirEnvir.Map));
    map.Doors = new();
    typeof(Server.MirEnvir.Map).GetMethod("LoadMapCellsv0",
        System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)!.Invoke(map, new object[] { bytes });

    Check(map.Doors.Count == 1 && map.DoorIndex[1, 2]?.index == 33);
    Check(map.DoorIndex[0, 1] == null);
    Check(map.Cells[1, 0].FishingAttribute == 5);
    Check(!map.CheckDoorOpen(new System.Drawing.Point(1, 2)));
    Check(map.CheckDoorOpen(new System.Drawing.Point(0, 1)));
}

static void CSharpMapInspection()
{
    var bytes = new byte[8 + 26];
    bytes[0] = 1;
    bytes[2] = 0x43;
    bytes[3] = 0x23;
    BitConverter.GetBytes((short)1).CopyTo(bytes, 4);
    BitConverter.GetBytes((short)1).CopyTo(bytes, 6);

    var valid = MapFileInspector.Inspect(bytes, bytes.Length);
    Check(valid.IsValid && valid.Format == "CSharpV1");

    bytes[0] = 2;
    var unsupported = MapFileInspector.Inspect(bytes, bytes.Length);
    Check(!unsupported.IsValid && unsupported.Error.Contains("Unsupported C# map version"));
}

static void TruncatedMapInspection()
{
    var bytes = new byte[52];
    BitConverter.GetBytes((short)2).CopyTo(bytes, 0);
    BitConverter.GetBytes((short)3).CopyTo(bytes, 2);

    var result = MapFileInspector.Inspect(bytes, bytes.Length);

    Check(!result.IsValid);
    Check(result.RequiredBytes == 124);
    Check(result.Error.Contains("truncated"));
}

static void DropPaths()
{
    string root = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));
    try
    {
        Directory.CreateDirectory(Path.Combine(root, "Provinces"));
        Directory.CreateDirectory(Path.Combine(root, "Shared"));
        string insert = Path.Combine(root, "Shared", "Bonus.txt").Replace(Path.DirectorySeparatorChar, '\\');
        File.WriteAllText(Path.Combine(root, "Provinces", "Oma.txt"), $"1/1 Gold 100\n#INSERT [{insert}]\n");
        File.WriteAllText(Path.Combine(root, "Shared", "Bonus.txt"), "1/2 Gold 200\n");
        var drops = new List<DropInfo>();
        DropInfo.Load(drops, "Oma", Path.Combine(root, "Provinces\\Oma.txt"), createIfNotExists: false);
        Check(drops.Count == 2 && drops[0].Gold == 100 && drops[1].Gold == 200);
        if (Path.DirectorySeparatorChar != '\\') Check(!File.Exists(Path.Combine(root, "Provinces\\Oma.txt")));
    }
    finally
    {
        Directory.Delete(root, true);
    }
}

static void InvalidData(Action action)
{
    try { action(); }
    catch (InvalidDataException) { return; }
    throw new Exception("Expected InvalidDataException");
}

static S.NPCGoods Goods() => new()
{
    Rate = 1.25f,
    HideAddedStats = true,
    List = new List<UserItem> { Item(new ItemInfo { Index = 123, StackSize = 20 }, 7) }
};

static void CompressedRoundTrip()
{
    Packet.IsServer = false;
    var goods = Goods();
    var following = new S.Connected().GetPacketBytes().ToArray();
    var bytes = goods.GetPacketBytes().Concat(following).ToArray();
    var decoded = (S.NPCGoods)Packet.ReceivePacket(bytes, out var extra);
    Check(decoded.Rate == goods.Rate && decoded.HideAddedStats);
    Check(decoded.List.Count == 1 && decoded.List[0].Count == 7);
    Check(decoded.List[0].ItemIndex == 123 && extra.SequenceEqual(following));
    Check(Packet.ReceivePacket(extra, out extra) is S.Connected && extra.Length == 0);
}

static void CompressedTrailer()
{
    Packet.IsServer = false;
    var bytes = Goods().GetPacketBytes().ToArray();
    bytes[^1] ^= 0x80;
    InvalidData(() => Packet.ReceivePacket(bytes, out _));
}

static void InvalidLengths()
{
    Packet.IsServer = true;
    for (ushort length = 0; length < 4; length++)
    {
        byte[] bytes = { (byte)length, 0, (byte)ClientPacketIds.Disconnect, 0 };
        InvalidData(() => Packet.ReceivePacket(bytes, out _));
    }
}

static void IncompleteFrames()
{
    Packet.IsServer = false;
    var bytes = Goods().GetPacketBytes().ToArray();
    for (int length = 0; length < bytes.Length; length++)
    {
        var partial = bytes[..length];
        Check(Packet.ReceivePacket(partial, out var extra) == null);
        Check(extra.SequenceEqual(partial));
    }
}

static UserItem Item(ItemInfo info, ushort count) => new(info) { Count = count };
static HumanObject Human(params UserItem[] inventory) => new()
{
    Info = new CharacterInfo { Inventory = inventory }
};

static void ExistingStacks()
{
    var info = new ItemInfo { StackSize = 20 };
    Check(Human(Item(info, 18), Item(info, 17)).CanGainItems(new[] { Item(info, 5) }));
    Check(!Human(Item(info, 18), Item(info, 17)).CanGainItems(new[] { Item(info, 6) }));
}

static void OverflowStack()
{
    var info = new ItemInfo { StackSize = 20 };
    Check(Human(Item(info, 19), null).CanGainItems(new[] { Item(info, 20) }));
}

static void IncomingStacks()
{
    var info = new ItemInfo { StackSize = 20 };
    var human = Human(new UserItem[1]);
    Check(human.CanGainItems(new[] { Item(info, 10), Item(info, 10) }));
    Check(!human.CanGainItems(new[] { Item(info, 11), Item(info, 10) }));
    var other = new ItemInfo { StackSize = 20 };
    Check(!human.CanGainItems(new[] { Item(info, 1), Item(other, 1) }));
    var equipment = new ItemInfo { StackSize = 1 };
    Check(!human.CanGainItems(new[] { Item(equipment, 1), Item(equipment, 1) }));
    Check(human.CanGainItems(new UserItem[] { null }));
}

static void CapacityDoesNotMutate()
{
    var info = new ItemInfo { StackSize = 20 };
    var existing = Item(info, 19);
    var incoming = Item(info, 10);
    var human = Human(existing, null);
    Check(human.CanGainItems(new[] { incoming }));
    Check(existing.Count == 19 && incoming.Count == 10);
    Check(ReferenceEquals(human.Info.Inventory[0], existing) && human.Info.Inventory[1] == null);
}

static void InvalidTradeDeposit()
{
    var item = Item(new ItemInfo { StackSize = 1 }, 1);
    var player = new TestPlayer { Info = new CharacterInfo() };
    player.Info.Inventory[0] = item;
    player.DepositTradeItem(0, 0);
    Check(ReferenceEquals(player.Info.Inventory[0], item) && player.Info.Trade[0] == null);
    Check(player.Packets.Last() is S.DepositTradeItem { Success: false });
    player.TradePartner = new TestPlayer { Info = new CharacterInfo() };
    player.DepositTradeItem(0, 0);
    Check(ReferenceEquals(player.Info.Inventory[0], item) && player.Info.Trade[0] == null);
}

static void CapacityMatchesInsertion()
{
    var random = new Random(731);
    var infos = new[]
    {
        new ItemInfo { StackSize = 20, Type = ItemType.Potion },
        new ItemInfo { StackSize = 10, Type = ItemType.Scroll },
        new ItemInfo { StackSize = 50, Type = ItemType.Amulet },
        new ItemInfo { StackSize = 1, Type = ItemType.Weapon }
    };
    UserItem NextItem()
    {
        var info = infos[random.Next(infos.Length)];
        return Item(info, (ushort)random.Next(1, info.StackSize + 1));
    }

    for (int sample = 0; sample < 500; sample++)
    {
        var human = new TestHuman { Info = new CharacterInfo() };
        for (int slot = 0; slot < human.Info.Inventory.Length; slot++)
            human.Info.Inventory[slot] = random.Next(20) == 0 ? null : NextItem();
        var incoming = Enumerable.Range(0, random.Next(1, 12)).Select(_ => NextItem()).ToArray();
        int[] expected = infos.Select(info => human.Info.Inventory.Concat(incoming)
            .Where(item => item?.Info == info).Sum(item => (int)item.Count)).ToArray();
        bool canGain = human.CanGainItems(incoming);
        foreach (var item in incoming) human.Insert(item);
        int[] actual = infos.Select(info => human.Info.Inventory
            .Where(item => item?.Info == info).Sum(item => (int)item.Count)).ToArray();
        Check(canGain == expected.SequenceEqual(actual));
    }
}

static void TradeGoldOverflow()
{
    var player = new TestPlayer { Account = new AccountInfo { Gold = 10 } };
    player.TradePartner = new TestPlayer { TradePartner = player };
    player.TradeGoldAmount = uint.MaxValue - 5;
    player.TradeGold(6);
    Check(player.Account.Gold == 10 && player.TradeGoldAmount == uint.MaxValue - 5);
    Check(player.Packets.Count == 0);
}

static void TradeGoldMaximum()
{
    var player = new TestPlayer { Account = new AccountInfo { Gold = 10 } };
    var partner = new TestPlayer { TradePartner = player };
    player.TradePartner = partner;
    player.TradeGoldAmount = uint.MaxValue - 5;
    player.TradeGold(5);
    Check(player.Account.Gold == 5 && player.TradeGoldAmount == uint.MaxValue);
    Check(player.Packets.Single() is S.LoseGold { Gold: 5 });
    Check(partner.Packets.Single() is S.TradeGold { Amount: uint.MaxValue });
}

static void SupermanPoison()
{
    var player = new TestPlayer { Info = new CharacterInfo(), GMNeverDie = true };
    foreach (PoisonType type in Enum.GetValues<PoisonType>())
        player.ApplyPoison(new Poison { PType = type, Duration = 10, Value = 5, TickSpeed = 1000 });
    Check(player.PoisonList.Count == 0 && player.Packets.Count == 0);
}

static void WeatherChanges()
{
    string file = Path.GetTempFileName();
    File.WriteAllText(file, "; maps rain snow fog\n0,1 5 0 0\n4 0 1 1\n");
    var climate = new Server.MirEnvir.Climate(file, new Random(7), 0);
    File.Delete(file);
    var seen = new List<WeatherSetting>();
    int told = 0;
    for (long time = 0; time < 24 * 3600_000L; time += 5000)
    {
        climate.Process(time, over => { if (over("0")) { told++; Check(over("1") && !over("D001")); } });
        if (seen.Count == 0 || seen[^1] != climate.Over("0")) seen.Add(climate.Over("0"));
        Check(climate.Over("0") == climate.Over("1") && climate.Over("D001") == WeatherSetting.None);
        Check((climate.Over("4") & WeatherSetting.Rain) == 0);
    }
    Check(told == seen.Count - 1);                                                      // told of each change, once
    Check(seen[0] == WeatherSetting.None && seen.All(w => w == WeatherSetting.None || (w & ~(WeatherSetting.Light | WeatherSetting.Heavy)) == WeatherSetting.Rain));
    for (int i = 1; i < seen.Count; i++)                                                // it never pours out of a clear sky
        Check(seen[i] != (WeatherSetting.Rain | WeatherSetting.Heavy) || seen[i - 1] == WeatherSetting.Rain);
    Check(seen.Contains(WeatherSetting.Rain | WeatherSetting.Heavy) && seen.Count(w => w == WeatherSetting.None) > 20);

    Check(Server.MirEnvir.Climate.TryParse(new[] { "snow", "big" }, out var asked) && asked == (WeatherSetting.Snow | WeatherSetting.Heavy));
    Check(Server.MirEnvir.Climate.TryParse(new[] { "Rain" }, out asked) && asked == WeatherSetting.Rain);
    Check(Server.MirEnvir.Climate.TryParse(new[] { "auto" }, out asked) && asked == null);
    Check(!Server.MirEnvir.Climate.TryParse(new[] { "hail" }, out _) && !Server.MirEnvir.Climate.TryParse(Array.Empty<string>(), out _));
    climate.Hold(WeatherSetting.Fog);
    told = 0;
    climate.Process(24 * 3600_000L, over => { if (over("0") && over("4")) told++; });
    Check(told == 1 && climate.Over("0") == WeatherSetting.Fog && climate.Over("D001") == WeatherSetting.None);
}

static void Cooking()
{
    ItemInfo raw = Item("肉"), meal = Item("烤肉"), other = Item("干肉");
    static ItemInfo Item(string name) => new() { Name = name };
    string file = Path.GetTempFileName();
    File.WriteAllText(file, "; raw meal seconds minutes\n肉 烤肉 14 20\n烤肉 nothing 9 9\n干肉 肉 soon 9\n");
    var book = new Server.MirEnvir.CookBook(file, name => new[] { raw, meal, other }.FirstOrDefault(i => i.Name == name));
    File.Delete(file);
    Check(book.For(raw) is { Seconds: 14 } dish && dish.Meal == meal && book.Minutes(meal) == 20);
    Check(book.For(meal) == null && book.For(other) == null);
    Check(Server.MirEnvir.CookBook.Share(20, 0.56) == 11 && Server.MirEnvir.CookBook.Share(7, 0.01) == 1 && Server.MirEnvir.CookBook.Share(0, 1) == 0);

    var stages = Enumerable.Range(0, 1500).Select(i => Server.MirEnvir.CookBook.At(i * 10, 14)).ToList();
    Check(stages[0] == Server.MirEnvir.CookBook.Doneness.Raw && stages[^1] == Server.MirEnvir.CookBook.Doneness.Burnt);
    Check(stages.Where((s, i) => i == 0 || s != stages[i - 1]).SequenceEqual(new[]
    {
        Server.MirEnvir.CookBook.Doneness.Raw, Server.MirEnvir.CookBook.Doneness.Done, Server.MirEnvir.CookBook.Doneness.Perfect,
        Server.MirEnvir.CookBook.Doneness.Done, Server.MirEnvir.CookBook.Doneness.Burnt
    }));

    int[] burn = new[] { WeatherSetting.None, WeatherSetting.Fog, WeatherSetting.Snow, WeatherSetting.Rain | WeatherSetting.Light,
        WeatherSetting.Rain, WeatherSetting.Rain | WeatherSetting.Heavy }.Select(Campfire.Burn).ToArray();
    Check(burn.SequenceEqual(new[] { 1, 1, 2, 3, 6, 15 }));
    Check(Campfire.Harm(200, 200) == 10 && Campfire.Harm(15, 15) == 1 && Campfire.Harm(4, 200) == 3 && Campfire.Harm(1, 200) == 0);
}

static void Meals()
{
    // Not in the cookbook, so the best of it lasts a minute.
    static UserItem Meal(int recovery, ushort quality) =>
        new(new ItemInfo { Durability = 10000, Stats = new Stats { [Stat.HealthRecovery] = recovery } }) { CurrentDura = quality, MaxDura = 10000 };
    if (Server.MirEnvir.Envir.Main.BuffInfoList.Count == 0) Server.MirEnvir.Envir.Main.BuffInfoList.AddRange(BuffInfo.Load());
    var player = new TestMeal { Info = new CharacterInfo() };
    Buff Fed() => player.HasBuff(BuffType.WonderDrug, out Buff buff) ? buff : null;
    long minute = Server.Settings.Minute;
    Check(player.Cook.Eat(Meal(10, 5000)) && Fed().ExpireTime == minute && Fed().Stats[Stat.HealthRecovery] == 5);
    Check(player.Cook.Eat(Meal(10, 9000)) && Fed().ExpireTime == 2 * minute);          // one on top of the other
    Check(Fed().Stats[Stat.HealthRecovery] == 7 && Fed().Values[1] == 90);              // and the average of both
    int eaten = 2;
    while (eaten < 1000 && player.Cook.Eat(Meal(10, 5000))) eaten++;
    Check(eaten == 200 && Fed().ExpireTime == Cook.Full);                               // no book of recipes here: a minute each
    Check(Fed().Stats[Stat.HealthRecovery] == 5);                                       // many small steps do not drift

    // An ordinary piece of meat, 5 of 10, lasts 10 minutes: it takes twenty to be full.
    var named = new Dictionary<string, ItemInfo>();
    var book = new Server.MirEnvir.CookBook(Path.Combine(PackEnvir(), "Cooking.txt"), name => named.TryGetValue(name, out ItemInfo info) ? info : named[name] = new ItemInfo { Name = name });
    Check(Cook.Full / (book.Minutes(named["烤肉"]) * 0.5 * minute) >= 20);

    // A spice makes more of the meat, and adds its own.
    UserItem roast = Meal(10, 8000);
    Cook.Season(roast, new ItemInfo { Effect = 2, Stats = new Stats { [Stat.MaxDC] = 3 } });
    Check(roast.AddedStats[Stat.HealthRecovery] == 5 && roast.AddedStats[Stat.MaxDC] == 2);
}

static string PackEnvir()
{
    for (string at = AppContext.BaseDirectory; at != null; at = Path.GetDirectoryName(at))
        if (Directory.Exists(Path.Combine(at, "Packs", "mir-176", "Envir"))) return Path.Combine(at, "Packs", "mir-176", "Envir");
    throw new DirectoryNotFoundException("Packs/mir-176");
}

static void FiresAndWood()
{
    ItemInfo Wood(byte grade) => new() { Name = "wood" + grade, Type = ItemType.Scroll, Shape = Cook.FirewoodShape, Effect = grade };
    ItemInfo plain = Wood(0), hard = Wood(1), fruit = Wood(2);
    var fire = new Campfire(null, new Point(5, 5), 1);
    fire.Feed(fruit, 5);
    Check(fire.Heat == 1);
    fire.Feed(plain, 5);
    Check(Math.Abs(fire.Heat - 0.9) < 1e-9 && fire.Left == 10);
    fire.Consume(5 * Campfire.Stick + 1);                                               // the poor wood goes first
    Check(fire.Heat == 1 && fire.Left == 4 && fire.Unburnt.Single() == (fruit, 4));
    var hearth = new Campfire(null, new Point(5, 5));
    Check(hearth.Hearth && hearth.Blocking && hearth.Heat < Campfire.HeatOf(plain) && !fire.Blocking);
    hearth.Feed(fruit, 2);                                                              // wood makes it hot, and it outlasts the wood
    Check(hearth.Heat == Campfire.HeatOf(fruit) && hearth.Left == 2);
    hearth.Consume(2 * Campfire.Stick);
    Check(hearth.Fuel == 0 && hearth.Heat == Campfire.HearthHeat);
    Check(Campfire.HeatOf(plain) < Campfire.HeatOf(hard) && Campfire.HeatOf(hard) < Campfire.HeatOf(fruit));

    // The best meat: over fruit wood it is best, over the hearth with a rare spice its effect is strongest.
    double open = Server.MirEnvir.CookBook.Finish(1, 1, true, 0, 0.5), spiced = Server.MirEnvir.CookBook.Finish(1, Campfire.HearthHeat, true, 2, 0.5);
    Check(open > spiced && spiced * Server.MirEnvir.CookBook.Zest(2) > open);
    Check(Server.MirEnvir.CookBook.Finish(0.5, 1, true, 0, 0) < Server.MirEnvir.CookBook.Finish(0.5, 1, true, 0, 1));

    var woods = new Server.MirEnvir.Woods();
    woods.See(20, 30, 0, 1380); woods.See(40, 40, 3, 1380); woods.See(50, 50, 0, 1377);  // another library; not the middle strip
    Check(woods.Count == 1 && woods.At(new Point(20, 25)) != null && woods.At(new Point(21, 26)) != null && woods.At(new Point(22, 25)) == null);
    var tree = woods.At(new Point(20, 25));
    int sticks = 0;
    for (int blow = 0; blow < 100; blow++) if (Server.MirEnvir.Woods.Cut(tree, 0, _ => 0) >= 0) sticks++;
    Check(sticks == Server.MirEnvir.Woods.Sticks && Server.MirEnvir.Woods.Cut(tree, 1, _ => 0) == null);
    Check(Server.MirEnvir.Woods.Cut(tree, Server.MirEnvir.Woods.Regrowth, _ => 99) == -1);
    Check(Server.MirEnvir.Woods.Cut(tree, Server.MirEnvir.Woods.Regrowth, most => most == 100 ? 34 : 0) == 0);
}

static void Leaps()
{
    // '#' is a wall, 'x' ground that cannot be landed on; the player stands before the first.
    static Footwork.Flight Plan(string ahead, int wanted) =>
        Footwork.Plan(wanted, at => at <= ahead.Length && ahead[at - 1] != '#', at => ahead[at - 1] == '.');
    Check(Plan("......", 4) == new Footwork.Flight(4, 0));
    Check(Plan(".###..", 1) == new Footwork.Flight(5, 3));                              // a wall near by is cleared, asked or not
    Check(Plan("#####xx.", 2) == new Footwork.Flight(8, 5));
    Check(Plan("....##..", 2) == new Footwork.Flight(2, 0) && Plan("....##..", 5) == new Footwork.Flight(7, 2));
    Check(Plan(new string('#', 19) + "..", 9) == new Footwork.Flight(20, 19));
    Check(Plan(new string('#', 20) + "..", 9) == null && Plan("....", 9) == null);
    Check(Footwork.Price(new(4, 0)) < Footwork.Price(new(6, 2)) && Footwork.Price(new(20, 19)) < 0.25);
    Check(Footwork.Price(new(20, 0)) > Footwork.Price(new(6, 0)));                      // no free travel over open ground
    Check(Footwork.Drain(0) == 0.01 && Footwork.Drain(10_000) > 5 * Footwork.Drain(0));
}

static void CatTools()
{
    ItemInfo rake = new() { Index = 7, Name = "钉耙", Type = ItemType.Weapon, Durability = 10000, StackSize = 1 };
    string file = Path.GetTempFileName();
    File.WriteAllText(file, "; monster item percent\n钉耙猫 钉耙 60\n钉耙猫王 钉耙 101\n多钩猫 钉耙 none\n鹿 nothing 1\n");
    var carried = new Server.MirEnvir.Carried(file, name => name == rake.Name ? rake : null);
    File.Delete(file);
    Check(carried.By(new MonsterInfo { Name = "钉耙猫" }) == (rake, 60) && carried.By(new MonsterInfo { Name = "钉耙猫王" }) == null);
    Check(carried.By(new MonsterInfo { Name = "多钩猫" }) == null && carried.By(new MonsterInfo { Name = "鹿" }) == null);
}

static void Recuts()
{
    ItemInfo Robe(int index, RequiredGender cut, short shape, uint price) =>
        new() { Index = index, Name = "robe" + index, Type = ItemType.Armour, RequiredGender = cut, Shape = shape, Price = price };
    ItemInfo his = Robe(1, RequiredGender.Male, 3, 100), hers = Robe(2, RequiredGender.Female, 3, 100), cheap = Robe(3, RequiredGender.Female, 3, 5),
        other = Robe(4, RequiredGender.Female, 4, 100), all = Robe(5, RequiredGender.None, 3, 100);
    ItemInfo[] list = { all, other, cheap, hers, his };
    Check(Tailor.Twin(his, list) == hers && Tailor.Twin(hers, list) == his);
    Check(Tailor.Twin(all, list) == null && Tailor.Twin(null, list) == null && Tailor.Twin(his, new[] { other }) == null);
}

static void Trains()
{
    var line = Server.MirEnvir.Railway.Line(new[] { new Point(0, 0), new Point(4, 2), new Point(4, 5) });
    Check(line.Count == 8 && line[0] == new Point(0, 0) && line[^1] == new Point(4, 5));
    for (int i = 1; i < line.Count; i++) Check(Functions.MaxDistance(line[i - 1], line[i]) == 1);

    const int cells = 100;
    long wait = Server.MirEnvir.Railway.Wait, trip = 33 * Server.MirEnvir.Railway.StrideTime, last = 0;
    int At(long time) => Server.MirEnvir.Railway.Timetable(time, cells).At;
    Check(Server.MirEnvir.Railway.Timetable(0, cells) == (0, wait) && At(wait - 1) == 0 && At(wait) == 3);
    Check(At(wait + trip) == 99 && At(2 * wait + trip - 1) == 99 && At(2 * (wait + trip)) == 0);
    for (long t = 0; t < 2 * (wait + trip); t += 50)
    {
        Check(Math.Abs(At(t) - last) <= Server.MirEnvir.Railway.Stride); // it never jumps
        last = At(t);
    }
}

static void HerbsGrow()
{
    var book = Server.MirEnvir.Herbs.Read(File.ReadLines(Path.Combine(PackEnvir(), "Herbal.txt"))).ToDictionary(h => h.Name);
    Check(book.Count > 440 && book.Values.Select(h => h.Number).Distinct().Count() == book.Count);
    Check(book.Values.All(h => h.Number > 0 && Server.MirEnvir.Herbs.FirstFlag + h.Number < Globals.FlagIndexCount));
    Check(book["钩吻"].Toxic == Server.MirEnvir.Herbs.Poison.Poisonous && book["附子"].Toxic == Server.MirEnvir.Herbs.Poison.Deadly && book["人参"].Toxic == Server.MirEnvir.Herbs.Poison.None);
    foreach (string line in File.ReadLines(Path.Combine(PackEnvir(), "Herbs.txt")).Where(l => l.Length > 0 && l[0] != ';'))
    {
        string[] p = line.Split(' ');
        Check(p.Length == 7 && book.ContainsKey(p[0]) && ("林草荒水崖树峰野".Contains(p[3]) || p[3].Split(',').Length == 3) && "常雨雾晴夜露".Contains(p[4]));
        Check(int.Parse(p[2]) > 0 && int.Parse(p[5]) is >= 1 and <= 3 && int.Parse(p[6]) > 0);
    }

    bool Up(string when, WeatherSetting weather, LightSetting light = LightSetting.Day) => Server.MirEnvir.Herbs.Up(when, weather, light);
    Check(Up("常", WeatherSetting.Snow) && Up("雨", WeatherSetting.Rain | WeatherSetting.Heavy) && !Up("雨", WeatherSetting.Fog));
    Check(Up("雾", WeatherSetting.Fog) && Up("晴", WeatherSetting.None) && !Up("晴", WeatherSetting.Rain));
    Check(Up("夜", WeatherSetting.None, LightSetting.Night) && !Up("夜", WeatherSetting.None));

    Check(Server.MirEnvir.Herbs.TooWet(WeatherSetting.Rain) && Server.MirEnvir.Herbs.TooWet(WeatherSetting.Snow) && !Server.MirEnvir.Herbs.TooWet(WeatherSetting.Fog));
    Check(Cook.Gentle(Campfire.HearthHeat) == 1 && Cook.Gentle(0.8) > Cook.Gentle(1.0) && Cook.Gentle(1.0) >= 0.7);   // tea wants a gentle fire

    int Yield(Server.MirEnvir.CookBook.Doneness stage, int rare) => Herbalist.Yield(stage, rare);
    Check(Yield(Server.MirEnvir.CookBook.Doneness.Perfect, 1) == 2 && Yield(Server.MirEnvir.CookBook.Doneness.Perfect, 3) == 1);
    Check(Yield(Server.MirEnvir.CookBook.Doneness.Done, 2) == 1 && Yield(Server.MirEnvir.CookBook.Doneness.Raw, 1) == 0 && Yield(Server.MirEnvir.CookBook.Doneness.Burnt, 1) == 0);
}

static void Medicines()
{
    string file = Path.Combine(PackEnvir(), "Medicines.txt");
    var named = new Dictionary<string, ItemInfo>();
    ItemInfo Item(string name) => named.TryGetValue(name, out var info) ? info : named[name] = new ItemInfo { Name = name };
    var stove = new Server.MirEnvir.Medicines(file, Item);
    var lines = Server.MirEnvir.Medicines.Read(File.ReadLines(file)).ToList();
    Check(stove.All.Count == lines.Count && lines.Select(l => l.Number).Distinct().Count() == lines.Count);
    Check(lines.All(l => l.Number > 0 && Server.MirEnvir.Medicines.FirstFlag + l.Number < Globals.FlagIndexCount && l.Herbs.Length is >= 2 and <= Server.MirEnvir.Medicines.Most));
    Check(lines.All(l => l.Does.All(d => d.What == "Cure" || Enum.TryParse<Stat>(d.What, out _))));
    // Every herb that is asked for grows somewhere, and the poisonous ones are asked for treated.
    var growing = File.ReadLines(Path.Combine(PackEnvir(), "Herbs.txt")).Where(l => l.Length > 0 && l[0] != ';').Select(l => l.Split(' ')[0]).Append("蛇胆").ToHashSet();
    var book = Server.MirEnvir.Herbs.Read(File.ReadLines(Path.Combine(PackEnvir(), "Herbal.txt"))).ToDictionary(h => h.Name);
    foreach (string herb in lines.SelectMany(l => l.Herbs))
    {
        bool treated = herb.StartsWith(Server.MirEnvir.Medicines.Treated);
        string name = treated ? herb[1..] : herb;
        Check(growing.Contains(name) && (name == "蛇胆" || treated == (book[name].Toxic >= Server.MirEnvir.Herbs.Poison.Poisonous)));
    }

    Server.MirEnvir.Medicines.Match Try(params string[] herbs) => stove.Try(herbs.Select(Item).ToHashSet()).Match;
    Check(stove.All.All(m => stove.Try(m.Herbs.ToHashSet()).Medicine == m));
    Check(Try("甘草", "桔梗") == Server.MirEnvir.Medicines.Match.Right && Try("麻黄", "甘草") == Server.MirEnvir.Medicines.Match.Missing);
    Check(Try("甘草", "桔梗", "艾") == Server.MirEnvir.Medicines.Match.TooMany && Try("甘草", "艾") == Server.MirEnvir.Medicines.Match.OneWrong);
    Check(Try("艾", "葛") == Server.MirEnvir.Medicines.Match.Nothing && Try("制附子", "制半夏") == Server.MirEnvir.Medicines.Match.Clash);
    Check(Apothecary.Treat(Server.MirEnvir.CookBook.Doneness.Perfect, 5) == 5 && Apothecary.Treat(Server.MirEnvir.CookBook.Doneness.Done, 5) == 3
        && Apothecary.Treat(Server.MirEnvir.CookBook.Doneness.Burnt, 5) == 0);

    if (Server.MirEnvir.Envir.Main.BuffInfoList.Count == 0) Server.MirEnvir.Envir.Main.BuffInfoList.AddRange(BuffInfo.Load());
    var player = new TestMeal { Info = new CharacterInfo() };
    UserItem Medicine(int much, ushort minutes)
    {
        var info = new ItemInfo { Type = ItemType.Potion, Shape = 7, Durability = minutes };
        info.Stats[Stat.MaxDC] = much;
        return new UserItem(info);
    }
    Buff Now() { player.HasBuff(BuffType.Impact, out Buff buff); return buff; }
    long minute = Server.Settings.Minute;
    Check(player.Apothecary.Take(Medicine(3, 10)) && Now().ExpireTime == 10 * minute && Now().Stats[Stat.MaxDC] == 3);
    Check(player.Apothecary.Take(Medicine(3, 10)) && Now().ExpireTime == 20 * minute);
    Check(player.Apothecary.Take(Medicine(6, 12)) && Now().ExpireTime == 12 * minute && Now().Stats[Stat.MaxDC] == 6);  // the stronger takes its place
    Check(!player.Apothecary.Take(Medicine(3, 10)) && Now().ExpireTime == 12 * minute);                                  // and the weaker does nothing
    int taken = 0;
    while (taken < 100 && player.Apothecary.Take(Medicine(6, 12))) taken++;
    Check(Now().ExpireTime <= Apothecary.Longest && taken == 4);
    Check(!player.Apothecary.Take(new UserItem(new ItemInfo { Type = ItemType.Potion, Shape = 7, Effect = 1 })));
}

static void PetsKeepUp()
{
    Check(!MonsterObject.TooFar(10, false, 0) && MonsterObject.TooFar(11, false, 0));
    Check(!MonsterObject.TooFar(14, true, 99999) && MonsterObject.TooFar(15, true, 0)); // a fight is let finish
    Check(!MonsterObject.TooFar(5, false, 2999) && MonsterObject.TooFar(5, false, 3000)); // stuck behind a wall
    Check(!MonsterObject.TooFar(4, false, 99999));
}

static void GuardsAndPets()
{
    MonsterObject Make(byte ai)
    {
        var made = MonsterObject.GetMonster(new MonsterInfo { Name = "test " + ai, AI = ai, Stats = new Stats() });
        made.Node = new LinkedList<MapObject>().AddLast(made);
        return made;
    }
    MonsterObject guard = Make(6), pet = Make(0), owner = Make(0);
    Check(pet.IsAttackTarget(guard));
    pet.Master = owner; owner.Pets.Add(pet);
    var before = (Server.Settings.GuardsStrikePets, Server.Settings.GuardsFightBack);
    try
    {
        Server.Settings.GuardsStrikePets = false;
        Check(!pet.IsAttackTarget(guard));
        Server.Settings.GuardsStrikePets = true;
        Check(pet.IsAttackTarget(guard));
        Server.Settings.GuardsFightBack = false;
        guard.Target = pet;
        Check(!guard.IsAttackTarget(pet) && guard.Blocking);
        Server.Settings.GuardsFightBack = true;
        Check(guard.IsAttackTarget(pet)); // struck, it strikes back
        guard.Target = null;
        Check(!guard.IsAttackTarget(pet) && !guard.IsAttackTarget(Make(0))); // nobody starts on a guard by themselves
        guard.Master = owner; // a guard that is a pet itself leaves others' alone
        Check(!pet.IsAttackTarget(guard));
    }
    finally { (Server.Settings.GuardsStrikePets, Server.Settings.GuardsFightBack) = before; }
}

static void RousedBeast()
{
    MonsterInfo Beast(string name, int hp, int min, int max) =>
        new() { Name = name, AI = 18, AttackSpeed = 0, Stats = new Stats { [Stat.HP] = hp, [Stat.MinDC] = min, [Stat.MaxDC] = max } };
    MonsterInfo calm = Beast("test beast", 100, 6, 20), roused = Beast("test beast1", 300, 20, 30);
    var list = Server.MirEnvir.Envir.Main.MonsterInfoList;
    list.Add(roused);
    try
    {
        var beast = (Server.MirObjects.Monsters.Shinsu)MonsterObject.GetMonster(calm);
        beast.PetLevel = 7;
        beast.RefreshAll();
        beast.HP = 120; // half of 100 + 7 * 20
        Check(beast.AttackSpeed == 1500);
        beast.MaxPetLevel = 7; // called by a spell of the third level
        beast.RefreshAll();
        Check(beast.AttackSpeed == 1200);
        Check(beast.Stats[Stat.MinDC] == 13 && beast.Stats[Stat.MaxDC] == 34);
        beast.Change(true);
        Check(beast.Stats[Stat.MinDC] == 27 && beast.Stats[Stat.MaxDC] == 44 && beast.Stats[Stat.HP] == 615 && beast.HP == 308);
        beast.Change(false);
        Check(beast.Stats[Stat.MaxDC] == 34 && beast.HP == 120);
        // 神兽 and 神兽1 of the seventh level, and an ordinary pet with a great deal of HP, by the sums of 1.76.
        Check(MonsterObject.PetGrowth(100, 7, true) == (700, 21) && MonsterObject.PetGrowth(300, 7, true) == (2100, 21));
        Check(MonsterObject.PetGrowth(300, 0, true) == (0, 0) && MonsterObject.PetGrowth(3000, 7, false) == (420, 14));
    }
    finally { list.Remove(roused); }
}

static void LotteryPays()
{
    var drawn = new int[7];
    for (int i = 0; i < Lottery.Tickets; i++) drawn[Lottery.Prize(i)]++;
    Check(drawn.SequenceEqual(new[] { 22815, 6, 10, 20, 150, 2000, 4999 }));
    double worth = Lottery.Prizes.Sum(p => (double)p.Gold * p.Tickets) / Lottery.Tickets;
    Check(worth is > 533 and < 534);
}

static void SameWind()
{
    // The same figures as in helm.test.js.
    void At(long time, params (MirDirection Dir, double Speed)[] speeds)
    {
        foreach (var (dir, speed) in speeds)
        {
            Check(Math.Abs(Server.MirEnvir.SeaWind.Speed(dir, time) - speed) < 1e-9);
            long least = Server.MirEnvir.SeaWind.Stride(600, dir, time);
            Check(least >= 600 && least <= Math.Max(600, 600 / speed));
        }
    }
    At(1700000000000, (MirDirection.Up, 0.7502136164876356), (MirDirection.DownRight, 0.9989485358060065), (MirDirection.Left, 0.7744050845460471));
    At(1766700000000, (MirDirection.Up, 0.7748851051143375), (MirDirection.DownRight, 0.9859768729146215), (MirDirection.Left, 0.6806654479754911));
}

static void GatewayIsNotBanned()
{
    var envir = Server.MirEnvir.Envir.Main;
    foreach (string ip in new[] { "127.0.0.1", "192.0.2.7" }) envir.UpdateIPBlock(ip, TimeSpan.FromHours(24));
    Check(!Server.MirEnvir.Envir.IPBlocks.ContainsKey("127.0.0.1") && Server.MirEnvir.Envir.IPBlocks.TryRemove("192.0.2.7", out _));
}

static void UnderBridges()
{
    // The same canal and the same answers as in helm.test.js.
    bool Water(Point p) => p.X is >= 8 and <= 12 && (p.Y < 9 || p.Y > 11);
    int Cells(int y, MirDirection dir, Func<Point, bool> water) =>
        Server.MirEnvir.SeaRoutes.Under(new Point(10, y), dir, 3, new Point(10, 10), 5, water)?.Count ?? 0;
    Check(Cells(8, MirDirection.Down, Water) == 4 && Cells(6, MirDirection.Down, Water) == 6 && Cells(5, MirDirection.Down, Water) == 0);
    Check(Cells(12, MirDirection.Up, Water) == 4);
    Check(Cells(8, MirDirection.Down, p => Water(p) || p.X == 7) == 0);
}

static void SeaReaches()
{
    bool Pond(Point p) => p.X is >= 0 and < 5 && p.Y is >= 0 and < 5;
    Check(Server.MirEnvir.SeaRoutes.Reaches(new Point(2, 2), 25, Pond));
    Check(!Server.MirEnvir.SeaRoutes.Reaches(new Point(2, 2), 26, Pond));
}

static void TeleportLanding()
{
    var from = new Point(10, 10);
    Point? Land(int steps, Func<Point, bool> open, Func<Point, bool> free) => HumanObject.LandingCell(from, MirDirection.Right, steps, open, free);
    Check(Land(9, _ => true, _ => true) == new Point(19, 10));
    Check(Land(9, p => p.X != 15, _ => true) == new Point(14, 10));            // a wall, with floor behind it
    Check(Land(5, _ => true, p => p.X != 12) == new Point(15, 10));            // over a monster
    Check(Land(5, _ => true, p => p.X < 14) == new Point(13, 10));             // the end is taken
    Check(Land(5, p => p.X < 13, p => p.X > 12) == null);                      // nowhere to stand
    Check(Land(9, p => p.X != 15 || Math.Abs(p.Y - 10) > 3, _ => true) == new Point(19, 10)); // around a short wall
    Check(Land(9, p => p.X != 15 || Math.Abs(p.Y - 10) > 30, _ => true) == new Point(14, 10)); // too long to go around
    Check(Land(9, p => p.X != 11, _ => true) == null);                          // up against a wall
}

sealed class TestPlayer : PlayerObject
{
    public List<Packet> Packets { get; } = new();
    public override void Enqueue(Packet packet) => Packets.Add(packet);
}

sealed class TestMeal : PlayerObject
{
    public override Buff AddBuff(BuffType type, MapObject owner, int duration, Stats stats, bool refreshStats, bool updateOnly, params int[] values) =>
        base.AddBuff(type, owner, duration, stats, false, updateOnly, values); // there are no tables to work the stats out from
    public override void Enqueue(Packet packet) { }
}

sealed class TestHuman : HumanObject
{
    public void Insert(UserItem item) => AddItem(item);
}
