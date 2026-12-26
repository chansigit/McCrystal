using System.Drawing;
using Server.MirObjects;

namespace Server.MirEnvir
{
    /// <summary>
    /// The herbs that grow wild. Envir/Herbal.txt names all of those in the grass volumes of 《本草纲目》, and their numbers
    /// there are what a character remembers finding. Envir/Herbs.txt has those that grow in the world: a line each with the
    /// herb, the map, how many, where, when, how rare it is and the minutes until one that is gone has grown again.
    /// They come up at other places every time. The web client reads Herbal.txt too (herbal.js).
    /// </summary>
    public sealed class Herbs
    {
        /// <summary>The characters' flags from this one on, by the herb's number: the scripts and quests use those below.</summary>
        public const int FirstFlag = 1000;
        /// <summary>The Shape of a herb among crafting materials.</summary>
        public const int Shape = 41;
        /// <summary>How long one stands before it withers and another comes up elsewhere, and how often the fields are looked at.</summary>
        private const long Life = 30 * 60 * 1000, Look = 3000;
        /// <summary>How long after word of a rare one there is none again: a fog brings up all of a kind at once.</summary>
        private const long Quiet = 20 * 60 * 1000;

        /// <summary>The first and the last of the tiles of snow that Tools/MapArt/valley.py lays on heights only a leap gets to.</summary>
        private const int Snow = 4450, Thaw = 4554;

        /// <summary>What the leaves of a tea are called before they are roasted, before its name, and the class of teas in the book.</summary>
        public const string Fresh = "鲜", Tea = "茶";

        public enum Poison { None, Slight, Poisonous, Deadly }
        public sealed record Herb(int Number, string Name, string Class, string Warmth, string Tastes, Poison Toxic);

        public sealed class Growing
        {
            public Herb Herb;
            public ItemInfo Item;
            public Map Map;
            public int Count, Rare;
            public string When;
            public long Regrowth, Told;
            public List<Point> Places;
            public readonly List<HerbPlant> Plants = new();
            /// <summary>When each of those that were picked is due again.</summary>
            public readonly List<long> Due = new();
        }

        private static Envir Envir => Envir.Main;
        public readonly Dictionary<string, Herb> Book = new();
        public readonly List<Growing> Fields = new();
        private long next;

        public Herbs(string folder, Func<string, Map> findMap, Func<string, ItemInfo> findItem)
        {
            string book = Path.Combine(folder, "Herbal.txt"), field = Path.Combine(folder, "Herbs.txt");
            if (!File.Exists(book)) return;
            foreach (Herb herb in Read(File.ReadLines(book))) Book[herb.Name] = herb;
            if (!File.Exists(field)) return;
            var grounds = new Dictionary<Map, Dictionary<string, List<Point>>>();
            foreach (string line in File.ReadLines(field))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length == 0 || p[0].StartsWith(';')) continue;
                if (p.Length != 7 || !Book.TryGetValue(p[0], out Herb herb) || (findItem(p[0]) ?? findItem(Fresh + p[0])) is not { } item || findMap(p[1]) is not { } map
                    || !int.TryParse(p[2], out int count) || !int.TryParse(p[5], out int rare) || !int.TryParse(p[6], out int minutes)
                    || "常雨雾晴夜露".IndexOf(p[4], StringComparison.Ordinal) < 0)
                {
                    MessageQueue.Instance.Enqueue($"Herbs.txt: cannot use '{line}'");
                    continue;
                }
                if (!grounds.TryGetValue(map, out var ground)) grounds[map] = ground = Grounds(map);
                // A tea garden is a circle on the map: x,y,cells.
                int[] circle = p[3].Contains(',') ? p[3].Split(',').Select(n => int.TryParse(n, out int v) ? v : 0).ToArray() : null;
                List<Point> places = circle is { Length: 3 }
                    ? ground["野"].Where(at => (at.X - circle[0]) * (at.X - circle[0]) + (at.Y - circle[1]) * (at.Y - circle[1]) <= circle[2] * circle[2] && !map.Woods.Near(at)).ToList()
                    : ground.GetValueOrDefault(p[3]);
                if (places == null || places.Count == 0)
                {
                    MessageQueue.Instance.Enqueue($"Herbs.txt: there is no such place on the map for '{line}'");
                    continue;
                }
                var growing = new Growing { Herb = herb, Item = item, Map = map, Count = count, Rare = rare, When = p[4], Regrowth = minutes * 60_000L, Places = places };
                // The rare ones are not all there for whoever comes first after a start.
                for (int i = 0; i < count; i++) growing.Due.Add(rare == 3 ? Envir.Time + Envir.Random.Next((int)growing.Regrowth) : 0);
                Fields.Add(growing);
            }
        }

        /// <summary>The herbs of the book, a line each: number|name|class|warmth|tastes|poison|what the book says.</summary>
        public static IEnumerable<Herb> Read(IEnumerable<string> lines)
        {
            foreach (string line in lines)
            {
                string[] p = line.Split('|');
                if (line.StartsWith(';') || p.Length < 7 || !int.TryParse(p[0], out int number)) continue;
                yield return new Herb(number, p[1], p[2], p[3], p[4], p[5] switch { "" => Poison.None, "小毒" => Poison.Slight, "大毒" => Poison.Deadly, _ => Poison.Poisonous });
            }
        }

        /// <summary>The cells of each kind of ground on a map, by the pictures it is drawn with.</summary>
        private static Dictionary<string, List<Point>> Grounds(Map map)
        {
            var kinds = new[] { "林", "草", "荒", "水", "崖", "树", "峰", "野" }.ToDictionary(k => k, _ => new List<Point>());
            string file = Path.Combine(Settings.MapPath, map.Info.FileName + ".map");
            if (!File.Exists(file)) return kinds;
            byte[] bytes = File.ReadAllBytes(file);
            // Only the classic format tells its ground in this way: 12 bytes to a cell.
            if (bytes.Length < 52 + (long)map.Width * map.Height * 12) return kinds;
            int Tile(int x, int y) => (BitConverter.ToUInt16(bytes, 52 + ((x & ~1) * map.Height + (y & ~1)) * 12) & 0x7FFF) - 1;
            bool Free(int x, int y) => x >= 0 && y >= 0 && x < map.Width && y < map.Height && map.GetCell(x, y).Valid;
            // What likes water does not grow by the sea.
            var salt = new Dictionary<Point, bool>();
            bool Salt(Point shore)
            {
                Point? wet = null;
                for (int way = 0; way < 16 && wet == null; way++)
                    if (Functions.PointMove(shore, (MirDirection)(way % 8), 1 + way / 8) is var by && map.GetCell(by).Water) wet = by;
                if (wet is not { } start) return false;
                if (salt.TryGetValue(start, out bool known)) return known;
                var pool = new List<Point> { start };
                var seen = new HashSet<Point>(pool);
                for (int i = 0; i < pool.Count; i++)
                    for (int way = 0; way < 8; way++)
                        if (Functions.PointMove(pool[i], (MirDirection)way, 1) is var next && next.X >= 0 && next.Y >= 0 && next.X < map.Width && next.Y < map.Height
                            && map.GetCell(next).Water && seen.Add(next)) pool.Add(next);
                foreach (Point cell in pool) salt[cell] = pool.Count >= SeaRoutes.Sea;
                return salt[start];
            }
            for (int x = 2; x < map.Width - 2; x++)
                for (int y = 2; y < map.Height - 2; y++)
                {
                    if (!Free(x, y) || map.Info.SafeZones.Any(zone => Functions.InRange(zone.Location, new Point(x, y), zone.Size + 3))
                        || map.Info.Movements.Any(way => Functions.InRange(way.Source, new Point(x, y), 4))) continue;
                    var at = new Point(x, y);
                    int walls = 0, water = 0;
                    for (int way = 0; way < 8; way++)
                    {
                        Point beside = Functions.PointMove(at, (MirDirection)way, 1);
                        if (map.GetCell(beside).Water || map.GetCell(Functions.PointMove(at, (MirDirection)way, 2)).Water) water++;
                        else if (!Free(beside.X, beside.Y)) walls++;
                    }
                    int tile = Tile(x, y);
                    if (tile is >= Snow and <= Thaw) { kinds["峰"].Add(at); continue; }
                    if (walls > 5) continue;                                      // nobody would get there
                    kinds["野"].Add(at);
                    if (water > 0) { if (!Salt(at)) kinds["水"].Add(at); }
                    else if (map.Woods.Near(at)) kinds["树"].Add(at);
                    else if (walls >= 2) kinds["崖"].Add(at);
                    else if (walls > 0) continue;
                    else if (tile is >= 1450 and < 1476) kinds["林"].Add(at);
                    else if (tile is >= 950 and < 975 or >= 1400 and < 1424) kinds["草"].Add(at);
                    else kinds["荒"].Add(at);
                }
            return kinds;
        }

        /// <summary>Whether a herb is up at a time of day and in a weather.</summary>
        public static bool Up(string when, WeatherSetting weather, LightSetting light)
        {
            const WeatherSetting wet = WeatherSetting.Rain | WeatherSetting.Snow | WeatherSetting.Fog;
            return when switch
            {
                "雨" => (weather & WeatherSetting.Rain) != 0,
                "雾" => (weather & WeatherSetting.Fog) != 0,
                "晴" => (weather & wet) == 0,
                "夜" => light is LightSetting.Night or LightSetting.Evening,
                _ => true,
            };
        }

        /// <summary>《茶经》: 其日有雨不采. And in a fog there is one more to pick.</summary>
        public static bool TooWet(WeatherSetting weather) => (weather & (WeatherSetting.Rain | WeatherSetting.Snow)) != 0;
        public static int InFog(WeatherSetting weather) => (weather & WeatherSetting.Fog) != 0 ? 1 : 0;

        public void Process()
        {
            if (Fields.Count == 0 || Envir.Time < next) return;
            next = Envir.Time + Look;
            foreach (Growing field in Fields)
            {
                bool up = Up(field.When, field.Map.Weather, Envir.Lights);
                foreach (HerbPlant plant in field.Plants.ToArray())
                    if (!plant.Held && (!up || Envir.Time >= plant.Withers))
                    {
                        Take(plant);
                        field.Due[^1] = Envir.Time + (up ? 0 : Look); // it only goes elsewhere, or waits for its weather
                    }
                if (!up) continue;
                for (int i = field.Due.Count - 1; i >= 0; i--)
                {
                    if (Envir.Time < field.Due[i] || Place(field) is not { } place) continue;
                    field.Due.RemoveAt(i);
                    var plant = new HerbPlant(field, place, Envir.Time + Life + Envir.Random.Next((int)Life / 2));
                    field.Plants.Add(plant);
                    if (field.Rare != 3 || Envir.Time < field.Told) continue;
                    field.Told = Envir.Time + Quiet;
                    Envir.Broadcast(new ServerPackets.Chat { Message = $"{field.Map.Info.Title}里飘来一阵异香，有人说是{field.Herb.Name}长出来了。", Type = ChatType.Announcement });
                }
            }
        }

        private static Point? Place(Growing field)
        {
            for (int i = 0; i < 20; i++)
            {
                Point at = field.Places[Envir.Random.Next(field.Places.Count)];
                Cell cell = field.Map.GetCell(at);
                if (cell.Valid && !(cell.Objects?.Any(ob => ob is HerbPlant or NPCObject or Campfire) ?? false)) return at;
            }
            return null;
        }

        /// <summary>Takes one off the ground; another is due after its time.</summary>
        public void Take(HerbPlant plant)
        {
            if (!plant.Field.Plants.Remove(plant)) return;
            plant.CurrentMap.RemoveObject(plant);
            plant.Despawn();
            long wait = plant.Field.Regrowth;
            plant.Field.Due.Add(Envir.Time + wait / 2 + Envir.Random.Next((int)wait));
        }

        public HerbPlant Find(Map map, uint id) => Fields.Where(f => f.Map == map).SelectMany(f => f.Plants).FirstOrDefault(p => p.ObjectID == id);
    }
}
