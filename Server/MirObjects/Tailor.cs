using Server.MirDatabase;
using Server.MirEnvir;
using S = ServerPackets;

namespace Server.MirObjects
{
    /// <summary>Recuts the armour a player wears for the other gender: men's and women's are different items with the same
    /// worth. The tailors' pages ask with CHECKRECUT and RECUT, and name it with $RECUT and $RECUTPRICE.</summary>
    public static class Tailor
    {
        /// <summary>The same armour cut for the other gender, or null.</summary>
        public static ItemInfo Twin(ItemInfo info, IEnumerable<ItemInfo> all)
        {
            if (info?.Type != ItemType.Armour || info.RequiredGender is not (RequiredGender.Male or RequiredGender.Female)) return null;
            RequiredGender other = info.RequiredGender == RequiredGender.Male ? RequiredGender.Female : RequiredGender.Male;
            return all.Where(i => i.Type == ItemType.Armour && i.RequiredGender == other && i.Shape == info.Shape && i.RequiredClass == info.RequiredClass &&
                    i.RequiredType == info.RequiredType && i.RequiredAmount == info.RequiredAmount)
                .OrderBy(i => Math.Abs((long)i.Price - info.Price)).ThenBy(i => i.Index).FirstOrDefault();
        }

        public static ItemInfo TwinOfWorn(PlayerObject player) => Twin(player.Info.Equipment[(int)EquipmentSlot.Armour]?.Info, Envir.Main.ItemInfoList);

        /// <summary>A tenth of what the armour is worth.</summary>
        public static uint Price(PlayerObject player) => Math.Max(100, (player.Info.Equipment[(int)EquipmentSlot.Armour]?.Info.Price ?? 0) / 10);

        public static bool Recut(PlayerObject player)
        {
            uint price = Price(player);
            if (TwinOfWorn(player) is not { } twin || player.Account.Gold < price) return false;
            player.Account.Gold -= price;
            player.Enqueue(new S.LoseGold { Gold = price });
            // It stays the same piece, with its wear and whatever was added to it.
            UserItem worn = player.Info.Equipment[(int)EquipmentSlot.Armour];
            worn.Info = twin;
            worn.ItemIndex = twin.Index;
            player.CheckItem(worn);
            player.Enqueue(new S.RefreshItem { Item = worn });
            player.RefreshStats();
            return true;
        }
    }
}
