using Server.MirDatabase;

namespace Server.MirEnvir
{
    /// <summary>What can be taken off the bodies of some monsters, on top of what they drop: Envir/Carried.txt,
    /// a line each with the monster, the item, and how many in a hundred still have it whole.</summary>
    public sealed class Carried
    {
        private readonly Dictionary<string, (ItemInfo Item, int Whole)> things = new();

        public Carried(string file, Func<string, ItemInfo> find)
        {
            if (!File.Exists(file)) return;
            foreach (string line in File.ReadLines(file))
            {
                string[] p = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
                if (p.Length == 0 || p[0].StartsWith(';')) continue;
                if (p.Length != 3 || find(p[1]) is not { } item || !int.TryParse(p[2], out int whole) || whole is < 1 or > 100)
                    MessageQueue.Instance.Enqueue($"Carried.txt: cannot use '{line}'");
                else things[p[0]] = (item, whole);
            }
        }

        public (ItemInfo Item, int Whole)? By(MonsterInfo monster) => things.TryGetValue(monster.Name, out var thing) ? thing : null;
    }
}
