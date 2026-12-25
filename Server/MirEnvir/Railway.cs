using System.Drawing;
using Server.MirObjects;

namespace Server.MirEnvir
{
    /// <summary>
    /// A track between two stops with a car starting from each end at the same moment, so that they pass
    /// half way. Read from Envir/Railway.txt, which the web client reads too (railway.js):
    /// <c>map 0</c>, two lines <c>stop name x y</c> for where people get off, and <c>track x y ...</c>, the
    /// bends of the line from the first stop to the second. Nobody can walk on the track, so whoever is on it is in a car.
    /// </summary>
    public sealed class Railway
    {
        /// <summary>The cells a car goes in one move, how long that takes, and how long it waits at a stop.</summary>
        public const int Stride = 3;
        public const long StrideTime = 400, Wait = 15000;
        /// <summary>How near a stop its passengers are, and how many a car holds.</summary>
        public const int Near = 12, Seats = 6;

        public sealed record Stop(string Name, Point Location);

        public readonly Map Map;
        public readonly Stop[] Stops;
        public readonly List<Point> Cells;
        public readonly RailCart[] Carts;
        private readonly List<PlayerObject>[] waiting = { new(), new() };

        private Railway(Map map, Stop[] stops, List<Point> cells)
        {
            Map = map;
            Stops = stops;
            Cells = cells;
            foreach (Point cell in cells) map.Cells[cell.X, cell.Y] = Cell.LowWall;
            Carts = new[] { new RailCart(this, 0), new RailCart(this, 1) };
        }

        public static Railway Load(string file, Func<string, Map> find)
        {
            if (!File.Exists(file)) return null;
            Map map = null;
            var stops = new List<Stop>();
            var bends = new List<Point>();
            foreach (string line in File.ReadLines(file))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length < 2 || p[0].StartsWith(';')) continue;
                if (p[0] == "map") map = find(p[1]);
                else if (p[0] == "stop" && p.Length == 4 && int.TryParse(p[2], out int x) && int.TryParse(p[3], out int y)) stops.Add(new Stop(p[1], new Point(x, y)));
                else if (p[0] == "track")
                    for (int i = 1; i + 1 < p.Length; i += 2)
                        if (int.TryParse(p[i], out x) && int.TryParse(p[i + 1], out y)) bends.Add(new Point(x, y));
            }
            List<Point> cells = bends.Count > 1 ? Line(bends) : null;
            if (map?.Cells == null || stops.Count != 2 || cells == null || !stops.All(s => map.ValidPoint(s.Location))
                || cells.Any(c => c.X < 0 || c.Y < 0 || c.X >= map.Width || c.Y >= map.Height || stops.Any(s => s.Location == c)))
            {
                MessageQueue.Instance.Enqueue("Railway.txt: it needs a map, two stops that can be walked to, and a track beside them");
                return null;
            }
            return new Railway(map, stops.ToArray(), cells);
        }

        /// <summary>Every cell of a line through some points, each beside the one before it.</summary>
        public static List<Point> Line(IReadOnlyList<Point> points)
        {
            var cells = new List<Point> { points[0] };
            for (int i = 1; i < points.Count; i++)
            {
                Point a = points[i - 1], b = points[i];
                int n = Functions.MaxDistance(a, b);
                for (int k = 1; k <= n; k++)
                    cells.Add(new Point(a.X + (int)Math.Round((b.X - a.X) * k / (double)n), a.Y + (int)Math.Round((b.Y - a.Y) * k / (double)n)));
            }
            return cells;
        }

        /// <summary>Where on a track of so many cells the first car is at a time, and how long until it next leaves a stop, 0 on the way. The second is as far from the other end.</summary>
        public static (int At, long Leaves) Timetable(long time, int cells)
        {
            long trip = (cells - 1 + Stride - 1) / Stride * StrideTime, half = Wait + trip, into = time % (2 * half);
            bool back = into >= half;
            if (back) into -= half;
            int gone = into < Wait ? 0 : (int)Math.Min(cells - 1, ((into - Wait) / StrideTime + 1) * Stride);
            return (back ? cells - 1 - gone : gone, Math.Max(0, Wait - into));
        }

        private static Envir Envir => Envir.Main;

        /// <summary>The milliseconds until a car next leaves; both do at once.</summary>
        private long NextLeaves()
        {
            long trip = (Cells.Count - 1 + Stride - 1) / Stride * StrideTime, into = Envir.Time % (Wait + trip);
            return into < Wait ? 0 : Wait + trip - into;
        }

        /// <summary>The stop somebody who is stranded on the track belongs to, or null off it.</summary>
        public Point? Off(Map map, Point location)
        {
            int at = map == Map ? Cells.IndexOf(location) : -1;
            return at < 0 ? null : Stops[at * 2 < Cells.Count ? 0 : 1].Location;
        }

        /// <summary>Puts a player in the car at their stop, or has them wait for it.</summary>
        public void Board(PlayerObject player)
        {
            if (player.Cart != null || player.Dead) return;
            int stop = Array.FindIndex(Stops, s => player.CurrentMap == Map && Functions.InRange(s.Location, player.CurrentLocation, Near));
            if (stop < 0) { Say(player, "要到车站才能上车。"); return; }
            if (player.RidingMount) { Say(player, "先下马，才能上车。"); return; }
            if (Carts.FirstOrDefault(c => c.StandsAt == stop) is { } cart)
            {
                if (cart.Take(player)) return;
                Say(player, "这一趟坐满了，请等下一趟。");
            }
            else Say(player, $"车还没到，大约 {NextLeaves() / 1000 + 1} 秒后进站。在车站等着，到了自动上车。");
            if (!waiting[stop].Contains(player)) waiting[stop].Add(player);
        }

        /// <summary>A car has come in and is empty: those still about get in.</summary>
        public void Arrived(RailCart cart, int stop)
        {
            foreach (PlayerObject player in waiting[stop].ToArray())
            {
                bool here = player.Node != null && !player.Dead && player.Cart == null && !player.RidingMount && player.CurrentMap == Map
                    && Functions.InRange(Stops[stop].Location, player.CurrentLocation, Near);
                if (!here || cart.Take(player)) waiting[stop].Remove(player);
            }
        }

        public static void Say(PlayerObject player, string text) => player.ReceiveChat(text, ChatType.Hint);
    }
}
