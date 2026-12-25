namespace Server.MirEnvir
{
    /// <summary>
    /// What raw meat turns into over a fire. Read from Envir/Cooking.txt, a line each: the meat, what
    /// it makes, the seconds until it burns, and the minutes a meal of the best quality lasts.
    /// </summary>
    public sealed class CookBook
    {
        public sealed record Dish(ItemInfo Meal, int Seconds, int Minutes);
        public enum Doneness { Raw, Done, Perfect, Burnt }

        /// <summary>Where the stages begin, in hundredths of the whole time. The web client draws the same (roast.js).</summary>
        public const int DoneAt = 55, PerfectAt = 75, PastAt = 88;

        private readonly Dictionary<ItemInfo, Dish> dishes = new();

        public CookBook(string file, Func<string, ItemInfo> find)
        {
            if (!File.Exists(file)) return;
            foreach (string line in File.ReadLines(file))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length == 0 || p[0].StartsWith(';')) continue;
                if (p.Length != 4 || find(p[0]) is not { } raw || find(p[1]) is not { } meal
                    || !int.TryParse(p[2], out int seconds) || seconds < 4 || !int.TryParse(p[3], out int minutes) || minutes < 1)
                {
                    MessageQueue.Instance.Enqueue($"Cooking.txt: cannot use '{line}'");
                    continue;
                }
                dishes[raw] = new Dish(meal, seconds, minutes);
            }
        }

        public Dish For(ItemInfo raw) => dishes.GetValueOrDefault(raw);

        /// <summary>The minutes the best of a meal lasts.</summary>
        public int Minutes(ItemInfo meal) => dishes.Values.FirstOrDefault(d => d.Meal == meal)?.Minutes ?? 1;

        /// <summary>How good a piece is, from nothing to 1.</summary>
        public static double Quality(UserItem item) => item.MaxDura == 0 ? 1 : Math.Min(1.0, (double)item.CurrentDura / item.MaxDura);

        /// <summary>The part of the meat's quality that is left when it was done, but not to a turn.</summary>
        public const double Missed = 0.7;

        /// <summary>What a meal of some quality is worth of the best one. The web client shows the same (meal.js).</summary>
        public static int Share(int best, double quality) => best <= 0 ? 0 : Math.Max(1, (int)Math.Floor(best * quality + 0.5));

        /// <summary>How good a roast gets: the meat's own quality, as far as the fire and the cook keep it, give or
        /// take a tenth of luck (0 to 1), and what the spice adds.</summary>
        public static double Finish(double raw, double heat, bool perfect, int spice, double luck) =>
            Math.Clamp(raw * heat * (perfect ? 1 : Missed) * (0.9 + 0.2 * luck) + 0.1 * spice, 0.05, 1);

        /// <summary>How much more a spice of a grade makes of what the meat does.</summary>
        public static double Zest(int spice) => 1 + 0.3 * spice;

        public static Doneness At(long passed, int seconds) => (passed / 10 / seconds) switch
        {
            < DoneAt => Doneness.Raw,
            >= 100 => Doneness.Burnt,
            >= PerfectAt and < PastAt => Doneness.Perfect,
            _ => Doneness.Done
        };
    }
}
