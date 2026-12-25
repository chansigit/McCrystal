using System.Drawing;
using Server.MirEnvir;
using S = ServerPackets;

namespace Server.MirObjects
{
    /// <summary>
    /// A fire to roast meat at: one somebody lit on the ground, which burns down, much faster in the rain,
    /// or a butcher's hearth, which is anyone's, never goes out, and is weak until wood is put on. They go out to the clients
    /// as a fire wall with Param set, facing down for a hearth, which the web client draws as what it is.
    /// </summary>
    public sealed class Campfire : SpellObject
    {
        /// <summary>How near the cook has to stay.</summary>
        public const int Reach = 2;
        /// <summary>What a stick of wood burns for in dry weather.</summary>
        public const long Stick = 60 * 1000;
        /// <summary>The sticks put on at a time, and the most a fire takes.</summary>
        public const int Armful = 5, Most = 10;
        /// <summary>The part of the meat's quality a hearth keeps with no wood on it, and the fires of the three kinds of wood.</summary>
        public const double HearthHeat = 0.6;
        private static readonly double[] WoodHeat = { 0.8, 0.9, 1.0 };

        public readonly bool Hearth;
        /// <summary>What is on the fire, the poorest wood first, which is what burns first.</summary>
        private readonly List<(ItemInfo Wood, long Fuel)> piles = new();
        /// <summary>The character who lit it, by index: the wood left is theirs.</summary>
        public readonly int Owner;

        public long Fuel => piles.Sum(pile => pile.Fuel);
        /// <summary>The whole sticks still unburnt.</summary>
        public int Left => (int)(Fuel / Stick);
        public IEnumerable<(ItemInfo Wood, int Sticks)> Unburnt => piles.Select(pile => (pile.Wood, (int)(pile.Fuel / Stick))).Where(pile => pile.Item2 > 0);

        public static double HeatOf(ItemInfo wood) => WoodHeat[Math.Min((int)wood.Effect, WoodHeat.Length - 1)];
        /// <summary>The part of the meat's quality this fire keeps: that of its wood, mixed as it is.</summary>
        public double Heat => Fuel == 0 ? Hearth ? HearthHeat : 0 : piles.Sum(pile => HeatOf(pile.Wood) * pile.Fuel) / Fuel;

        public override bool Blocking => Hearth;

        /// <summary>A hearth.</summary>
        public Campfire(Map map, Point location) : this(map, location, -1)
        {
            Hearth = true;
            Direction = MirDirection.Down;
            TickTime = Envir.Time + Settings.Second;
        }

        public Campfire(Map map, Point location, int owner)
        {
            Owner = owner;
            Spell = Spell.FireWall;
            CurrentMap = map;
            CurrentLocation = location;
            Direction = MirDirection.Up;
            TickTime = Envir.Time + Settings.Second;
        }

        public bool Out => Node == null || !Hearth && Fuel <= 0;

        public void Feed(ItemInfo wood, int sticks)
        {
            int at = piles.FindIndex(pile => pile.Wood == wood);
            if (at >= 0) piles[at] = (wood, piles[at].Fuel + sticks * Stick);
            else piles.Add((wood, sticks * Stick));
            piles.Sort((a, b) => HeatOf(a.Wood).CompareTo(HeatOf(b.Wood)));
        }

        public void Consume(long fuel)
        {
            while (fuel > 0 && piles.Count > 0)
            {
                var (wood, left) = piles[0];
                if (left > fuel) piles[0] = (wood, left - fuel);
                else piles.RemoveAt(0);
                fuel -= left;
            }
        }

        /// <summary>How many times faster than in dry weather wood burns away.</summary>
        public static int Burn(WeatherSetting weather)
        {
            if ((weather & WeatherSetting.Rain) != 0)
                return (weather & WeatherSetting.Light) != 0 ? 3 : (weather & WeatherSetting.Heavy) != 0 ? 15 : 6;
            return (weather & WeatherSetting.Snow) != 0 ? 2 : 1;
        }

        public static Campfire Near(Map map, Point at, int reach = Reach, uint id = 0)
        {
            for (int y = at.Y - reach; y <= at.Y + reach; y++)
                for (int x = at.X - reach; x <= at.X + reach; x++)
                {
                    if (!map.ValidPoint(x, y) || map.GetCell(x, y).Objects is not { } objects) continue;
                    foreach (MapObject ob in objects)
                        if (ob is Campfire { Out: false } fire && (id == 0 || fire.ObjectID == id)) return fire;
                }
            return null;
        }

        public override void Process()
        {
            if (Envir.Time < TickTime) return;
            if (Hearth)
            {
                // What was put on burns down under its hood, whatever the weather, and the hearth burns on.
                if (Fuel > 0) Consume(Envir.Time - TickTime + Settings.Second);
                TickTime = Envir.Time + Settings.Second;
                return;
            }
            Consume((Envir.Time - TickTime + Settings.Second) * Burn(CurrentMap.Weather));
            TickTime = Envir.Time + Settings.Second;
            if (Fuel <= 0) { PutOut(); return; }
            foreach (MapObject ob in CurrentMap.GetCell(CurrentLocation).Objects.ToArray()) ProcessSpell(ob);
        }

        /// <summary>
        /// Burns whoever steps into the fire, though never to death, and throws them back out the way they
        /// came, or to whatever side is free. Someone running over it is burnt and gone.
        /// </summary>
        public override void ProcessSpell(MapObject ob)
        {
            if (Hearth || ob.Dead || Out) return;
            int harm;
            switch (ob)
            {
                case HumanObject human:
                    harm = Harm(human.HP, human.Stats[Stat.HP]);
                    if (harm > 0) human.ChangeHP(-harm);
                    break;
                case MonsterObject monster: // pushed in: they do not walk into it
                    harm = Math.Min(20, Harm(monster.HP, monster.Stats[Stat.HP]));
                    if (harm > 0) monster.ChangeHP(-harm);
                    break;
                default:
                    return;
            }
            if (harm > 0) ob.BroadcastDamageIndicator(DamageType.Hit, -harm);
            if (ob.CurrentLocation != CurrentLocation) return;

            MirDirection back = Functions.ReverseDirection(ob.Direction);
            foreach (int turn in new[] { 0, 1, 7, 2, 6, 3, 5, 4 })
            {
                MirDirection way = (MirDirection)(((int)back + turn) % 8);
                Point to = Functions.PointMove(CurrentLocation, way, 1);
                // Not from one fire into the next.
                if (!CurrentMap.ValidPoint(to) || CurrentMap.GetCell(to).Objects.Any(o => o is Campfire)) continue;
                if (ob.Pushed(this, way, 1) > 0) return;
            }
        }

        /// <summary>A twentieth of all the health there is, but never the last of it.</summary>
        public static int Harm(int hp, int max) => Math.Min(Math.Max(1, max / 20), hp - 1);

        /// <summary>A house or a small room: no sky over it, and no bigger than one. Caves are, and have air.</summary>
        public static bool Indoors(Map map) => map.Width <= Room && map.Height <= Room && Envir.Climate?.Has(map.Info.FileName) != true;
        private const int Room = 55;

        /// <summary>Whether a fire here leaves people room to go round it, and keeps off the ways to other maps.</summary>
        public static bool HasRoom(Map map, Point at)
        {
            int open = 0;
            for (int way = 0; way < 8; way++)
                if (map.ValidPoint(Functions.PointMove(at, (MirDirection)way, 1))) open++;
            return open >= 6 && !map.Info.Movements.Any(m => Functions.InRange(m.Source, at, 2));
        }

        public void PutOut()
        {
            if (Node == null) return;
            piles.Clear();
            CurrentMap.RemoveObject(this);
            Despawn();
        }

        /// <summary>Lights the hearths of a pack, a line each: the map and the cell.</summary>
        public static void LightHearths(string file, Func<string, Map> find)
        {
            if (!File.Exists(file)) return;
            foreach (string line in File.ReadLines(file))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length == 0 || p[0].StartsWith(';')) continue;
                if (p.Length != 3 || find(p[0]) is not { } map || !int.TryParse(p[1], out int x) || !int.TryParse(p[2], out int y) || !map.ValidPoint(x, y))
                {
                    MessageQueue.Instance.Enqueue($"Hearths.txt: cannot use '{line}'");
                    continue;
                }
                var hearth = new Campfire(map, new Point(x, y));
                map.AddObject(hearth);
                hearth.Spawned();
            }
        }

        public override Packet GetInfo() => new S.ObjectSpell
        {
            ObjectID = ObjectID, Location = CurrentLocation, Spell = Spell, Direction = Direction, Param = true
        };
    }
}
