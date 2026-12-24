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
    ("Weather sets in lightly, and is told once", WeatherChanges)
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

sealed class TestHuman : HumanObject
{
    public void Insert(UserItem item) => AddItem(item);
}
