namespace Server.MirEnvir
{
    /// <summary>
    /// Rain, snow and fog that come and go. Envir/Weather.txt has a line for each sky: the maps under
    /// it, and how likely rain, snow and fog are there against each other: <c>0,1 6 2 2</c>. A map
    /// that is not listed is indoors.
    /// </summary>
    public sealed class Climate
    {
        private const int Minute = 60_000;

        private sealed class Sky
        {
            public HashSet<string> Maps;
            public int Rain, Snow, Fog;
            public WeatherSetting Now;
            public long Until;
            /// <summary>The stages still to come, each with its length.</summary>
            public readonly Queue<(WeatherSetting Weather, long Length)> Ahead = new();
        }

        private readonly List<Sky> skies = new();
        private readonly Random random;
        private WeatherSetting? held;
        private bool heldChanged;

        public Climate(string file, Random random, long time)
        {
            this.random = random;
            if (!File.Exists(file)) return;
            foreach (string line in File.ReadLines(file))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length == 0 || p[0].StartsWith(';')) continue;
                if (p.Length != 4 || !int.TryParse(p[1], out int rain) || !int.TryParse(p[2], out int snow) ||
                    !int.TryParse(p[3], out int fog) || rain < 0 || snow < 0 || fog < 0 || rain + snow + fog == 0)
                {
                    MessageQueue.Instance.Enqueue($"Weather.txt: cannot use '{line}'");
                    continue;
                }
                skies.Add(new Sky
                {
                    Maps = new HashSet<string>(p[0].Split(','), StringComparer.OrdinalIgnoreCase),
                    Rain = rain, Snow = snow, Fog = fog, Until = time + Minutes(1, 8)
                });
            }
        }

        private long Minutes(int from, int to) => random.Next(from * Minute, to * Minute);
        private Sky At(string map) => skies.Find(s => s.Maps.Contains(map));
        public bool Has(string map) => At(map) != null;
        public WeatherSetting Over(string map) => At(map) is { } sky ? held ?? sky.Now : WeatherSetting.None;

        /// <summary>Keeps one weather everywhere, or with null lets it change by itself again.</summary>
        public void Hold(WeatherSetting? weather)
        {
            held = weather;
            heldChanged = true;
        }

        /// <summary>Moves the weather on, and says which maps it changed over.</summary>
        public void Process(long time, Action<Func<string, bool>> tell)
        {
            if (heldChanged)
            {
                heldChanged = false;
                tell(Has);
            }
            foreach (Sky sky in skies)
            {
                if (time < sky.Until) continue;
                if (sky.Ahead.Count == 0) Plan(sky);
                WeatherSetting before = sky.Now;
                (sky.Now, long length) = sky.Ahead.Dequeue();
                sky.Until = time + length;
                if (held == null && sky.Now != before) tell(sky.Maps.Contains);
            }
        }

        // One spell of weather and the clear sky after it. Rain and snow set in lightly, may grow
        // heavier, and ease off the way they came.
        private void Plan(Sky sky)
        {
            int pick = random.Next(sky.Rain + sky.Snow + sky.Fog);
            if (pick >= sky.Rain + sky.Snow)
                sky.Ahead.Enqueue((WeatherSetting.Fog, Minutes(4, 10)));
            else
            {
                WeatherSetting kind = pick < sky.Rain ? WeatherSetting.Rain : WeatherSetting.Snow;
                int peak = random.Next(10) switch { < 4 => 1, < 8 => 2, _ => 3 };
                for (int i = 1 - peak; i < peak; i++)
                    sky.Ahead.Enqueue((kind | (peak - Math.Abs(i)) switch
                    {
                        1 => WeatherSetting.Light, 2 => WeatherSetting.None, _ => WeatherSetting.Heavy
                    }, Minutes(2, 5)));
            }
            sky.Ahead.Enqueue((WeatherSetting.None, Minutes(8, 20)));
        }

        /// <summary>Reads what a game master types: "rain big", "fog", "clear"; "auto" gives null.</summary>
        public static bool TryParse(IEnumerable<string> words, out WeatherSetting? weather)
        {
            string[] w = words.Select(x => x.ToUpperInvariant()).ToArray();
            weather = null;
            if (w.Length == 1 && w[0] == "AUTO") return true;
            if (w.Length is 0 or > 2) return false;
            switch (w[0])
            {
                case "RAIN": weather = WeatherSetting.Rain; break;
                case "SNOW": weather = WeatherSetting.Snow; break;
                case "FOG": weather = WeatherSetting.Fog; return w.Length == 1;
                case "CLEAR": weather = WeatherSetting.None; return w.Length == 1;
                default: return false;
            }
            if (w.Length == 1) return true;
            switch (w[1])
            {
                case "SMALL" or "LIGHT": weather |= WeatherSetting.Light; return true;
                case "MEDIUM": return true;
                case "BIG" or "HEAVY": weather |= WeatherSetting.Heavy; return true;
                default: return false;
            }
        }
    }
}
