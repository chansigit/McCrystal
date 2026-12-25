namespace Server.MirEnvir
{
    /// <summary>
    /// What can be made of herbs. Envir/Medicines.txt has a line to each medicine: a number that never changes, the name,
    /// where it comes from, the herbs, the Shape of the potion, the minutes it lasts, what it does and a riddle.
    /// The importer makes the items from the same lines. Players are told the riddles, and the herbs only once they have found out.
    /// </summary>
    public sealed class Medicines
    {
        /// <summary>The characters' flags from this one on, by the medicine's number. Those of the herbs come before it.</summary>
        public const int FirstFlag = 1600;
        /// <summary>The Shapes among materials of a poisonous herb and of one that has been treated.</summary>
        public const int RawShape = 42, TreatedShape = 43;
        /// <summary>The Shape among potions of a medicine that works for a while.</summary>
        public const int PotionShape = 7;
        public const int Most = 4;
        public const string Treated = "制";

        public sealed record Line(int Number, string Name, string Kind, string[] Herbs, short Shape, ushort Minutes, (string What, int Much)[] Does, string Riddle);
        public sealed record Medicine(Line Line, ItemInfo Item, HashSet<ItemInfo> Herbs);
        public enum Match { Right, Missing, TooMany, OneWrong, Nothing, Clash }

        public readonly List<Medicine> All = new();

        public Medicines(string file, Func<string, ItemInfo> find)
        {
            if (!File.Exists(file)) return;
            foreach (Line line in Read(File.ReadLines(file)))
            {
                var herbs = line.Herbs.Select(find).ToHashSet();
                if (find(line.Name) is { } item && !herbs.Contains(null) && herbs.Count == line.Herbs.Length) All.Add(new Medicine(line, item, herbs));
                else MessageQueue.Instance.Enqueue($"Medicines.txt: cannot use {line.Name}");
            }
        }

        public static IEnumerable<Line> Read(IEnumerable<string> lines)
        {
            foreach (string text in lines)
            {
                string[] p = text.Split((char[])null, 8, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length == 0 || p[0].StartsWith(';')) continue;
                if (p.Length != 8) throw new InvalidDataException($"Medicines.txt: '{text}'");
                yield return new Line(int.Parse(p[0]), p[1], p[2], p[3].Split('+'), short.Parse(p[4]), ushort.Parse(p[5]),
                    p[6].Split(',').Select(d => d.Split(':')).Select(d => (d[0], int.Parse(d[1]))).ToArray(), p[7]);
            }
        }

        /// <summary>Whether something goes into the pot at all.</summary>
        public bool Takes(ItemInfo info) => info.Type == ItemType.CraftingMaterial && info.Shape is Herbs.Shape or RawShape or TreatedShape
            || All.Any(m => m.Herbs.Contains(info));

        /// <summary>What some herbs make together, or how near they come to something.</summary>
        public (Match Match, Medicine Medicine) Try(HashSet<ItemInfo> herbs)
        {
            if (All.FirstOrDefault(m => m.Herbs.SetEquals(herbs)) is { } right) return (Match.Right, right);
            // One of the eighteen that must not meet: 半夏 and the root that 附子 grows on.
            if (herbs.Any(h => h.Name == "制半夏") && herbs.Any(h => h.Name == "制附子")) return (Match.Clash, null);
            if (All.Any(m => herbs.IsProperSubsetOf(m.Herbs))) return (Match.Missing, null);
            if (All.Any(m => herbs.IsProperSupersetOf(m.Herbs))) return (Match.TooMany, null);
            if (All.Any(m => m.Herbs.Count == herbs.Count && m.Herbs.Count(herbs.Contains) == herbs.Count - 1)) return (Match.OneWrong, null);
            return (Match.Nothing, null);
        }
    }
}
