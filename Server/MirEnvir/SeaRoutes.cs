using System.Drawing;

namespace Server.MirEnvir
{
    /// <summary>
    /// Which side of one map's sea leads to which side of another's. Read from Envir/SeaRoutes.txt,
    /// a line each: <c>3 N 5 S</c>. Every route runs both ways. <c>桥 0 268 202 9</c> is a bridge boats go under:
    /// a map, its middle and how far it reaches from there. The web client reads the same file (helm.js).
    /// </summary>
    public sealed class SeaRoutes
    {
        /// <summary>A boat this close to the side of a map crosses over, and comes out well clear of it.</summary>
        public const int Edge = 4, Arrival = 12;
        /// <summary>Water that reaches fewer cells than this is a pond, not the sea.</summary>
        public const int Sea = 3000;

        public sealed record Route(Map From, char Side, Map To, char ToSide);

        private readonly List<Route> routes = new List<Route>();
        public sealed record Bridge(Map Map, Point Middle, int Reach);
        private readonly List<Bridge> bridges = new List<Bridge>();

        public SeaRoutes(string file, Func<string, Map> find)
        {
            if (!File.Exists(file)) return;
            foreach (string line in File.ReadLines(file))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length == 5 && p[0] == "桥")
                {
                    if (find(p[1]) is Map over && int.TryParse(p[2], out int x) && int.TryParse(p[3], out int y) && int.TryParse(p[4], out int reach))
                        bridges.Add(new Bridge(over, new Point(x, y), reach));
                    else MessageQueue.Instance.Enqueue($"SeaRoutes.txt: cannot use '{line}'");
                    continue;
                }
                if (p.Length != 4 || p[0].StartsWith(';')) continue;
                Map a = find(p[0]), b = find(p[2]);
                char sideA = char.ToUpperInvariant(p[1][0]), sideB = char.ToUpperInvariant(p[3][0]);
                if (a == null || b == null || !"NSWE".Contains(sideA) || !"NSWE".Contains(sideB))
                {
                    MessageQueue.Instance.Enqueue($"SeaRoutes.txt: cannot use '{line}'");
                    continue;
                }
                routes.Add(new Route(a, sideA, b, sideB));
                routes.Add(new Route(b, sideB, a, sideA));
            }
        }

        public IEnumerable<Route> From(Map map) => routes.Where(r => r.From == map);

        /// <summary>Where a boat at a point comes out, or null when it is not at the end of a route.</summary>
        public (Map Map, Point Location)? Crossing(Map map, Point at)
        {
            foreach (Route route in routes)
            {
                if (route.From != map || Depth(map, route.Side, at) > Edge) continue;
                bool level = route.Side is 'N' or 'S', toLevel = route.ToSide is 'N' or 'S';
                double along = (level ? at.X : at.Y) / (double)(level ? map.Width : map.Height);
                if (Arrive(route.To, route.ToSide, (int)(along * (toLevel ? route.To.Width : route.To.Height))) is Point landing)
                    return (route.To, landing);
            }
            return null;
        }

        /// <summary>The cells a boat goes over to come out behind a bridge no more than so many cells ahead, or null.</summary>
        public List<Point> Under(Map map, Point from, MirDirection dir, int ahead)
        {
            foreach (Bridge bridge in bridges)
                if (bridge.Map == map && Functions.InRange(from, bridge.Middle, bridge.Reach + ahead) &&
                    Under(from, dir, ahead, bridge.Middle, bridge.Reach, map.IsWater) is { } way) return way;
            return null;
        }
        internal static List<Point> Under(Point from, MirDirection dir, int ahead, Point middle, int reach, Func<Point, bool> water)
        {
            var way = new List<Point>();
            int bank = 0; // the first cell that is not water
            for (int i = 1; i <= ahead + 2 * reach; i++)
            {
                Point at = Functions.PointMove(from, dir, i);
                way.Add(at);
                if (water(at))
                {
                    if (bank == 0) continue;
                    // The corner of a bank is no bridge: there the water goes round.
                    return Joined(bank == 1 ? from : way[bank - 2], at) ? null : way;
                }
                if (bank == 0 && (bank = i) > ahead) return null;
                if (!Functions.InRange(at, middle, reach)) return null;
            }
            return null;

            bool Joined(Point a, Point b)
            {
                var seen = new HashSet<Point> { a };
                var queue = new Queue<Point>(seen);
                while (queue.Count > 0)
                {
                    Point at = queue.Dequeue();
                    if (at == b) return true;
                    for (int i = 0; i < 8; i++)
                    {
                        Point next = Functions.PointMove(at, (MirDirection)i, 1);
                        if (Functions.InRange(next, middle, reach + 4) && water(next) && seen.Add(next)) queue.Enqueue(next);
                    }
                }
                return false;
            }
        }

        /// <summary>The middle of the water along a side, where the big map names the way out.</summary>
        public static Point? Mark(Map map, char side) => Arrive(map, side, (side is 'N' or 'S' ? map.Width : map.Height) / 2);

        private static int Depth(Map map, char side, Point at) => side switch
        {
            'N' => at.Y, 'S' => map.Height - 1 - at.Y, 'W' => at.X, _ => map.Width - 1 - at.X
        };

        private static Point? Arrive(Map map, char side, int along)
        {
            int length = side is 'N' or 'S' ? map.Width : map.Height;
            for (int off = 0; off < length; off++)
                foreach (int i in off == 0 ? new[] { along } : new[] { along - off, along + off })
                {
                    // Clear of the corners too, which may be another route's side.
                    if (i < Arrival || i >= length - Arrival) continue;
                    Point p = side switch
                    {
                        'N' => new Point(i, Arrival), 'S' => new Point(i, map.Height - 1 - Arrival),
                        'W' => new Point(Arrival, i), _ => new Point(map.Width - 1 - Arrival, i)
                    };
                    if (map.IsWater(p) && Reaches(p, Sea, map.IsWater)) return p;
                }
            return null;
        }

        /// <summary>Whether at least so many cells of a kind join up with this one.</summary>
        public static bool Reaches(Point from, int count, Func<Point, bool> open)
        {
            var seen = new HashSet<Point> { from };
            var queue = new Queue<Point>(seen);
            while (queue.Count > 0 && seen.Count < count)
            {
                Point at = queue.Dequeue();
                for (int i = 0; i < 8; i++)
                {
                    Point next = Functions.PointMove(at, (MirDirection)i, 1);
                    if (open(next) && seen.Add(next)) queue.Enqueue(next);
                }
            }
            return seen.Count >= count;
        }
    }
}
