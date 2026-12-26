namespace Server.MirObjects
{
    /// <summary>
    /// The prizes of 彩票 and how often they are drawn, as 1.76 has them (WinLottery… in its !setup.txt). A ticket is
    /// worth 533 gold on average, so it has to cost more than that (ItemStage.cs), or it would make money out of nothing.
    /// </summary>
    public static class Lottery
    {
        public const int Tickets = 30000;
        /// <summary>From the first prize to the sixth: what it pays, and how many tickets of all win it.</summary>
        public static readonly (uint Gold, int Tickets)[] Prizes =
            { (1000000, 6), (200000, 10), (100000, 20), (10000, 150), (1000, 2000), (500, 4999) };

        /// <summary>The prize of a ticket, 1 being the first and 0 none. Numbers go from 0 to Tickets.</summary>
        public static int Prize(int number)
        {
            for (int i = 0; i < Prizes.Length; i++)
                if ((number -= Prizes[i].Tickets) < 0) return i + 1;
            return 0;
        }
    }
}
