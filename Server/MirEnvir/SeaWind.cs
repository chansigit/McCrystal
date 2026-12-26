namespace Server.MirEnvir
{
    /// <summary>
    /// The wind at sea. It is reckoned from the clock, so the web client (helm.js) comes to the same without being told;
    /// change both together. The tests of both sides hold the same figures.
    /// </summary>
    public static class SeaWind
    {
        /// <summary>What of a stride's time a boat may be early: the wind turns a little while a packet is on its way.</summary>
        private const double Early = 0.05;

        /// <summary>The bearing it blows towards, 0 being north and going round with the clock, and its strength from 0 to 1.</summary>
        public static (double Bearing, double Strength) At(long unixMilliseconds)
        {
            double m = unixMilliseconds / 60000.0;
            return (Math.Sin(m / 17) * 1.9 + Math.Sin(m / 41 + 2) * 2.6 + Math.Sin(m / 7 + 1) * 0.35,
                0.62 + 0.25 * Math.Sin(m / 11 + 0.5) + 0.13 * Math.Sin(m / 4.3));
        }

        /// <summary>What part of its best speed a boat makes: all of it with the wind, about half against a strong one.</summary>
        public static double Speed(MirDirection dir, long unixMilliseconds)
        {
            var (bearing, strength) = At(unixMilliseconds);
            return 1 - (1 - Math.Cos((int)dir * Math.PI / 4 - bearing)) / 2 * 0.52 * strength;
        }

        /// <summary>The least time a stride takes that would take so long on a dead run.</summary>
        public static long Stride(long deadRun, MirDirection dir, long unixMilliseconds) =>
            Math.Max(deadRun, (long)(deadRun / Speed(dir, unixMilliseconds) * (1 - Early)));
    }
}
