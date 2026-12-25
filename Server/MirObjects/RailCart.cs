using System.Drawing;
using Server.MirEnvir;
using S = ServerPackets;

namespace Server.MirObjects
{
    /// <summary>A car of the railway. It goes out to the clients as an NPC that moves, and carries players along.</summary>
    public sealed class RailCart : DecoObject
    {
        public const string Title = "轨道车";
        private readonly Railway railway;
        private readonly int number;
        private readonly List<PlayerObject> riders = new();
        private int at;

        public RailCart(Railway railway, int number)
        {
            this.railway = railway;
            this.number = number;
            Name = Title;
            at = Now();
            CurrentMap = railway.Map;
            CurrentLocation = railway.Cells[at];
            CurrentMap.AddObject(this);
            Spawned();
        }

        private int Now()
        {
            int first = Railway.Timetable(Envir.Time, railway.Cells.Count).At;
            return number == 0 ? first : railway.Cells.Count - 1 - first;
        }

        /// <summary>The stop this car stands at, or -1 on the way.</summary>
        public int StandsAt => at == 0 ? 0 : at == railway.Cells.Count - 1 ? 1 : -1;

        public override void SetOperateTime() => OperateTime = Envir.Time + 50;

        public override void Process()
        {
            riders.RemoveAll(rider =>
            {
                if (rider.Node != null && !rider.Dead && rider.CurrentMap == CurrentMap && rider.CurrentLocation == CurrentLocation) return false;
                if (rider.Cart == this) rider.Cart = null;
                return true;
            });

            int to = Now();
            if (to == at) return;
            var way = new List<Point>();
            for (int step = Math.Sign(to - at); at != to;) way.Add(railway.Cells[at += step]);

            Point from = CurrentLocation;
            Direction = Functions.DirectionFromPoint(way.Count > 1 ? way[^2] : from, way[^1]);
            CurrentMap.GetCell(from).Remove(this);
            CurrentLocation = way[^1];
            CurrentMap.GetCell(CurrentLocation).Add(this);
            foreach (PlayerObject player in CurrentMap.Players)
            {
                bool saw = Functions.InRange(from, player.CurrentLocation, Globals.DataRange), sees = Functions.InRange(CurrentLocation, player.CurrentLocation, Globals.DataRange);
                if (sees) player.Enqueue(saw ? new S.ObjectRun { ObjectID = ObjectID, Direction = Direction, Location = CurrentLocation } : GetInfo());
                else if (saw && !riders.Contains(player)) player.Enqueue(new S.ObjectRemove { ObjectID = ObjectID });
            }
            foreach (PlayerObject rider in riders) rider.Carry(way, Direction);

            if (StandsAt is >= 0 and var stop)
            {
                foreach (PlayerObject rider in riders.ToArray())
                {
                    PutDown(rider, railway.Stops[stop].Location);
                    Railway.Say(rider, $"{railway.Stops[stop].Name}到了。");
                }
                railway.Arrived(this, stop);
            }
        }

        public bool Take(PlayerObject player)
        {
            if (riders.Count >= Railway.Seats) return false;
            riders.Add(player);
            player.Cart = this;
            if (player.CurrentLocation != CurrentLocation) player.Carry(Railway.Line(new[] { player.CurrentLocation, CurrentLocation }).Skip(1).ToList(), player.Direction);
            Railway.Say(player, $"坐稳了，开往{railway.Stops[1 - StandsAt].Name}。");
            return true;
        }

        private void PutDown(PlayerObject rider, Point location)
        {
            riders.Remove(rider);
            rider.Cart = null;
            rider.Carry(Railway.Line(new[] { CurrentLocation, location }).Skip(1).ToList(), rider.Direction);
        }

        public override Packet GetInfo() => new S.ObjectNPC
        {
            ObjectID = ObjectID, Name = Name, NameColour = Color.Lime, Colour = Color.White, Image = 3, Location = CurrentLocation, Direction = Direction,
        };
    }
}
