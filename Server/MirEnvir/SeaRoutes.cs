using System.Drawing;

namespace Server.MirEnvir
{
    /// <summary>
    /// Which side of one map's sea leads to which side of another's. Read from Envir/SeaRoutes.txt,
    /// a line each: <c>3 N 5 S</c>. Every route runs both ways.
    /// </summary>
    public sealed class SeaRoutes
    {
        /// <summary>A boat this close to the side of a map crosses over, and comes out well clear of it.</summary>
        public const int Edge = 4, Arrival = 12;
        /// <summary>Water that reaches fewer cells than this is a pond, not the sea.</summary>
        private const int Sea = 3000;

        public sealed record Route(Map From, char Side, Map To, char ToSide);

        private readonly List<Route> routes = new List<Route>();

        public SeaRoutes(string file, Func<string, Map> find)
        {
            if (!File.Exists(file)) return;
            foreach (string line in File.ReadLines(file))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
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
