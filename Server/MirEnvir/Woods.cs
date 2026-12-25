using System.Drawing;
using Server.MirDatabase;

namespace Server.MirEnvir
{
    /// <summary>
    /// The trees of a map that can be cut for wood. A map never says "tree": the classic ones are pictures sawn into
    /// strips, one to a cell, so each is found by its middle strip. The web client finds them the same way (trees.js).
    /// </summary>
    public sealed class Woods
    {
        // The middle strip in the Objects library, the trunk's foot from that cell, and how often in a hundred
        // it gives hard and fruit wood. Saplings are left alone.
        private sealed record Kind(int Strip, int X, int Y, int Hard, int Fruit);
        private static readonly Kind[] Kinds =
        {
            new(1376 + 4, 0, -5, 20, 5),   // maple
            new(1360 + 3, 0, -5, 30, 4),   // ash
            new(1368 + 3, 0, -4, 25, 4),   // elm
            new(1386 + 4, -1, -6, 20, 4),  // gum
            new(1401 + 5, -1, -6, 15, 18), // chestnut
            new(1412 + 7, -1, -6, 45, 4),  // oak
        };
        /// <summary>The sticks in a tree, and how long it takes to have them again.</summary>
        public const int Sticks = 10, Regrowth = 15 * 60 * 1000;

        public sealed class Tree
        {
            public int Hard, Fruit, Left = Sticks;
            public long GrownAt;
        }

        private readonly Dictionary<Point, Tree> trees = new();
        public int Count => trees.Count;

        /// <summary>Looks at the front picture of a cell while the map is read.</summary>
        public void See(int x, int y, int library, int picture)
        {
            if (library != 0) return;
            foreach (Kind kind in Kinds)
                if (kind.Strip == picture) trees[new Point(x + kind.X, y + kind.Y)] = new Tree { Hard = kind.Hard, Fruit = kind.Fruit };
        }

        /// <summary>Whether a tree stands within two cells.</summary>
        public bool Near(Point cell)
        {
            for (int y = -2; y <= 2 && trees.Count > 0; y++)
                for (int x = -2; x <= 2; x++)
                    if (trees.ContainsKey(new Point(cell.X + x, cell.Y + y))) return true;
            return false;
        }

        /// <summary>The tree whose trunk is at a cell or right beside it.</summary>
        public Tree At(Point cell)
        {
            if (trees.Count == 0) return null;
            if (trees.TryGetValue(cell, out Tree tree)) return tree;
            for (int y = -1; y <= 1; y++)
                for (int x = -1; x <= 1; x++)
                    if (trees.TryGetValue(new Point(cell.X + x, cell.Y + y), out tree)) return tree;
            return null;
        }

        /// <summary>The grade of wood a blow brings down: 0 firewood, 1 hard, 2 fruit; -1 for none, and null for a bare tree.</summary>
        public static int? Cut(Tree tree, long now, Func<int, int> dice)
        {
            if (tree.Left == 0 && now >= tree.GrownAt) tree.Left = Sticks;
            if (tree.Left == 0) return null;
            if (dice(100) >= 35) return -1;
            if (--tree.Left == 0) tree.GrownAt = now + Regrowth;
            int kind = dice(100);
            return kind < tree.Fruit ? 2 : kind < tree.Fruit + tree.Hard ? 1 : 0;
        }

        /// <summary>An axe: a weapon with this Effect.</summary>
        public const byte AxeEffect = 50;
        public static bool IsAxe(ItemInfo info) => info?.Type == ItemType.Weapon && info.Effect == AxeEffect;
    }
}
