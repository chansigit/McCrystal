using System.Drawing;
using Server.MirEnvir;

namespace Server.MirObjects
{
    /// <summary>A herb in the ground. The clients get it as a decoration: its Image is First and the number of the herb,
    /// and a Step more for each degree of rarity over the first.</summary>
    public sealed class HerbPlant : DecoObject
    {
        public const int First = 10000, Step = 10000;
        public readonly Herbs.Growing Field;
        public readonly long Withers;
        /// <summary>How many are digging at it now.</summary>
        public int Diggers;
        public bool Held => Diggers > 0;
        /// <summary>Whether the snakes that lie by a rare one have been roused.</summary>
        public bool Roused;

        public HerbPlant(Herbs.Growing field, Point location, long withers)
        {
            Field = field;
            Withers = withers;
            Name = field.Herb.Name;
            Image = First + (field.Rare - 1) * Step + field.Herb.Number;
            CurrentMap = field.Map;
            CurrentLocation = location;
            CurrentMap.AddObject(this);
            Spawned();
        }

        public override void SetOperateTime() => OperateTime = Envir.Time + 60_000;
    }
}
