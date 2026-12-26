using System.Drawing;
using Server.MirDatabase;
using Server.MirEnvir;
using S = ServerPackets;

namespace Server.MirObjects
{
    /// <summary>
    /// Two ways to get about faster, which every player has and pays for in health, though never to death:
    /// a sprint, dearer the longer it lasts, and a leap, dearer the more it clears.
    /// The web client asks as it would of an NPC: [@SPRINT direction cells] and [@LEAP direction cells].
    /// </summary>
    public sealed class Footwork
    {
        public const string SprintCall = "[@SPRINT ", LeapCall = "[@LEAP ";
        /// <summary>A stride of the sprint: three cells in this time, a little faster than 野蛮冲撞.</summary>
        public const int Stride = 3;
        public const long StrideTime = 300;
        /// <summary>The farthest a leap goes, how near what it clears has to be, and the clear ground it crosses for nothing.</summary>
        public const int Farthest = 20, Near = 3, Free = 6;
        /// <summary>The open cells there have to be around the end of a leap, so that nobody lands in a hole in a wall.</summary>
        private const int Room = 30;

        private static Envir Envir => Envir.Main;
        private readonly PlayerObject player;
        private long tired, last;
        private double owed;

        public Footwork(PlayerObject player) => this.player = player;

        /// <summary>Does what a client asks. False when it asked for neither.</summary>
        public bool Command(string key)
        {
            bool sprint = key.StartsWith(SprintCall, StringComparison.Ordinal);
            if (!sprint && !key.StartsWith(LeapCall, StringComparison.Ordinal)) return false;
            string[] words = key.TrimEnd(']').Split(' ');
            if (words.Length != 3 || !byte.TryParse(words[1], out byte dir) || dir > 7 || !int.TryParse(words[2], out int cells) || cells < 1 || !(sprint ? Sprint((MirDirection)dir, Math.Min(cells, Stride)) : Leap((MirDirection)dir, Math.Min(cells, Farthest))))
                player.Enqueue(new S.UserLocation { Direction = player.Direction, Location = player.CurrentLocation });
            return true;
        }

        /// <summary>The part of all health a second of sprinting takes, after so many milliseconds of it.</summary>
        public static double Drain(long sprinted) => 0.01 + 0.005 * sprinted / 1000;

        private bool Able(string why)
        {
            if (player.RidingMount || player.Afloat) { Say($"骑马坐船的时候{why}。"); return false; }
            if (player.Overloaded) { Say($"背包太重，{why}。"); return false; }
            return player.CanMove && player.CanWalk && player.CanRun;
        }

        private bool Sprint(MirDirection dir, int cells)
        {
            if (!Able("跑不起来")) return false;
            int most = player.Stats[Stat.HP];
            bool free = player.GMNeverDie;
            if (!free && player.HP * 10 <= most) { Say("你已经跑不动了，歇一歇吧。"); return false; }
            // Rest takes the tiredness away as fast as the sprint brought it.
            tired = Math.Max(0, tired - Math.Max(0, Envir.Time - last - StrideTime));
            if (!player.Run(dir, cells)) return true; // it has told the client itself
            last = Envir.Time;
            tired += StrideTime;
            if (free) return true;
            owed += most * Drain(tired) * StrideTime / 1000;
            Pay((int)owed);
            owed -= (int)owed;
            return true;
        }

        private void Pay(int health)
        {
            health = Math.Min(health, player.HP - 1);
            if (health > 0) player.ChangeHP(-health);
        }

        public sealed record Flight(int Cells, int Cleared);

        /// <summary>
        /// Where a leap of so many cells comes down: the first good cell from there on. When something is in the way
        /// it is cleared, however short the leap that was asked for. Null when there is nowhere within reach.
        /// </summary>
        /// <param name="open">Whether a cell so far ahead is ground at all.</param>
        /// <param name="fit">Whether one that is can be landed on.</param>
        public static Flight Plan(int wanted, Func<int, bool> open, Func<int, bool> fit)
        {
            int wall = Enumerable.Range(1, Near).FirstOrDefault(at => !open(at)), cleared = 0;
            for (int at = 1; at <= Farthest; at++)
            {
                if (!open(at)) cleared++;
                else if (at >= wanted && at > wall && fit(at)) return new Flight(at, cleared);
            }
            return null;
        }

        /// <summary>The part of all health a leap takes: a little for any, and one hundredth for every cell of wall, water or
        /// trees below it. Clear ground costs the same past the first few cells.</summary>
        public static double Price(Flight flight) => 0.02 + 0.01 * (flight.Cleared + Math.Max(0, flight.Cells - flight.Cleared - Free));

        /// <summary>How long a leap is in the air, which the web client works out too (footwork.js).</summary>
        public static long Airtime(int cells) => Math.Min(2400, 400 + 45 * cells);

        private bool Leap(MirDirection dir, int wanted)
        {
            if (!Able("跳不起来")) return false;
            Map map = player.CurrentMap;
            if (map.Info.NoTeleport) { Say("这里施展不了轻功。"); return false; }
            if (Envir.Conquests.Any(c => c.WarIsOn && (c.Info.MapIndex == map.Info.Index || c.Info.ExtraMaps.Contains(map.Info.Index))))
            {
                Say("攻城的时候施展不了轻功。");
                return false;
            }
            Point from = player.CurrentLocation;
            Point Ahead(int cells) => Functions.PointMove(from, dir, cells);
            if (Plan(wanted, at => map.ValidPoint(Ahead(at)) && map.CheckDoorOpen(Ahead(at)), at => Fit(map, Ahead(at))) is not { } flight)
            {
                Say("那边没有落脚的地方。");
                return false;
            }
            int price = player.GMNeverDie ? 0 : Math.Max(1, (int)Math.Ceiling(player.Stats[Stat.HP] * Price(flight)));
            if (player.HP <= price) { Say($"气血不够，跳过去要 {price} 点。"); return false; }

            player.Leap(dir, flight.Cells, Airtime(flight.Cells));
            Pay(price);
            return true;
        }

        private static bool Fit(Map map, Point at)
        {
            if (map.GetCell(at).Objects?.Any(ob => ob.Blocking || ob is Campfire) == true || map.Info.Movements.Any(m => m.Source == at)) return false;
            var seen = new HashSet<Point> { at };
            var next = new Queue<Point>(seen);
            while (next.Count > 0 && seen.Count < Room)
            {
                Point cell = next.Dequeue();
                for (int i = 0; i < 8; i++)
                {
                    Point step = Functions.PointMove(cell, (MirDirection)i, 1);
                    if (map.ValidPoint(step) && seen.Add(step)) next.Enqueue(step);
                }
            }
            return seen.Count >= Room;
        }

        private void Say(string text) => player.ReceiveChat(text, ChatType.Hint);
    }
}
