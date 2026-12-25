using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Prices, shortages, and coin that loses its worth. Runs only with <see cref="WorldFeatures.Markets"/>.</summary>
/// <remarks>
/// <para><b>A price is what a place lacks, less what its roads bring.</b> Each town with a road, and each
/// place big enough to hold a market without one, first gets the price its own ground, harvest and quarrels
/// would give. Then every road pulls its two ends together, the busier the harder. So a failed harvest is
/// dear where it failed and only felt further off, and a road that closes leaves each end with its own
/// want.</para>
///
/// <para><b>Prices are kept in silver, and paid in coin.</b> When a crown at the end of its means puts less
/// silver in the coin, nothing becomes scarcer and everything costs more. Its neighbours take the coin less
/// willingly, until a later ruler with peace and money calls it in.</para>
///
/// <para>After the routes, so that it reads the roads as this year left them. What it finds is read by the
/// others the year after, see <see cref="Markets"/>.</para>
/// </remarks>
public sealed class MarketSystem : ISystem
{
    /// <summary>How much of the way to its new level a price goes in a year.</summary>
    private const double Haste = 0.6;

    /// <summary>How hard a full road pulls the prices of its ends together.</summary>
    private const double RoadPull = 0.8;

    /// <summary>What a realm at war pays more for iron and everything the armies take.</summary>
    private const double WarIron = 1.35;
    private const double WarGoods = 1.10;

    private const double Occupied = 1.4;

    /// <summary>The price from which those who have grain to sell wait for a better one.</summary>
    private const double HoardingFrom = 1.35;

    private const double DearBread = 1.85;
    private const double DearGoods = 2.0;
    private const double PlentyAgain = 1.5;

    /// <summary>Years a realm remembers a dear year too well to call the next one by the name.</summary>
    private const int DearAgain = 40;

    // ---- Coin ----
    private const int CoinPopulation = 2500;
    private const double StrainRate = 0.25;
    private const double HardPressed = 0.50;
    private const double DebasementChance = 0.16;
    private const double LeastSilver = 0.5;
    private const int ToldAgain = 15;
    private const double ReformChance = 0.10;

    // ---- Markets that fail ----
    private const int BusyBefore = 20;
    private const int SilentFor = 5;

    private static readonly string[] Names = { "bread", "iron", "cloth", "salt", "timber" };

    public string Name => "markets";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        MarketState state = world.Features.Markets ??= new MarketState();
        IRng rng = world.Root.Fork(Name, year);

        bool[] fighting = Fighting(world);
        int[] roads = Price(world, state, fighting, year);
        Average(world, state, fighting, year);

        foreach (Civilization realm in world.ActiveCivilizations())
        {
            if (state.Realms.TryGetValue(realm.Id, out RealmMarket? market))
            {
                Mint(world, realm, market!, fighting[realm.Id.Index], year, rng.Fork("coin", realm.Id.ToDiscriminator()));
            }
        }

        Trade(world, state, roads, fighting, year);
    }

    private static bool[] Fighting(WorldState world)
    {
        var fighting = new bool[world.Civilizations.Count];
        foreach (War war in world.ActiveWars())
        {
            foreach (EntityId id in war.Attackers) fighting[id.Index] = true;
            foreach (EntityId id in war.Defenders) fighting[id.Index] = true;
        }

        return fighting;
    }

    // -----------------------------------------------------------------------
    // Prices
    // -----------------------------------------------------------------------

    /// <summary>Sets this year's price of everything in every market. Returns how many roads each town has.</summary>
    private static int[] Price(WorldState world, MarketState state, bool[] fighting, int year)
    {
        int count = world.Settlements.Count;
        var roads = new int[count];
        foreach (TradeRoute route in world.ActiveTradeRoutes())
        {
            roads[route.SettlementAId.Index]++;
            roads[route.SettlementBId.Index]++;
        }

        var local = new double[count][];
        for (int i = 0; i < count; i++)
        {
            Settlement town = world.Settlements[i];
            if (!town.IsActive || (roads[i] == 0 && town.Tier < SettlementTier.Town)) continue;

            state.Towns.TryGetValue(town.Id, out TownMarket? market);
            local[i] = OwnPrices(world, town, market, roads[i] > 0, fighting[town.CivilizationId.Index], year);
        }

        // One pass, from the prices each place would have had alone, so the order of the roads says nothing.
        var pulled = new double[count][];
        var weight = new double[count];
        foreach (TradeRoute route in world.ActiveTradeRoutes())
        {
            int a = route.SettlementAId.Index, b = route.SettlementBId.Index;
            if (local[a] is null || local[b] is null) continue;
            double pull = RoadPull * route.Traffic;
            Pull(a, b, pull);
            Pull(b, a, pull);
        }

        void Pull(int to, int from, double pull)
        {
            double[] sum = pulled[to] ??= new double[Markets.Goods];
            for (int good = 0; good < Markets.Goods; good++) sum[good] += pull * local[from][good];
            weight[to] += pull;
        }

        for (int i = 0; i < count; i++)
        {
            if (local[i] is not { } prices) continue;

            if (pulled[i] is { } brought)
            {
                for (int good = 0; good < Markets.Goods; good++)
                {
                    prices[good] = (prices[good] + brought[good]) / (1.0 + weight[i]);
                }
            }

            EntityId id = world.Settlements[i].Id;
            if (!state.Towns.TryGetValue(id, out TownMarket? market))
            {
                market = new TownMarket(year, prices);
                state.Towns[id] = market;
            }
            else
            {
                for (int good = 0; good < Markets.Goods; good++)
                {
                    market!.Prices[good] += Haste * (prices[good] - market.Prices[good]);
                }
            }

            // In the same years everywhere, so that two towns can be laid side by side.
            if (market!.Rows.Count == 0 || year % Markets.TownStep == 0)
            {
                market.Rows.Add(Row(year, market.Prices, 1.0));
            }
        }

        return roads;
    }

    /// <summary>What everything would cost in a town nobody brought anything to.</summary>
    private static double[] OwnPrices(
        WorldState world, Settlement town, TownMarket? market, bool connected, bool atWar, int year)
    {
        Region region = world.Regions[town.RegionId];
        SettlementSpecialization trade = town.Specialization;
        double crowd = town.Tier switch { SettlementTier.City => 1.12, SettlementTier.Town => 1.04, _ => 1.0 };

        // The harvest the population system fed this place with.
        double harvest = world.Harvest.QualityAt(region, year);
        double yield = harvest < 0.5
            ? 1.0 + (1.7 * (0.5 - harvest))
            : 1.0 - (0.5 * (harvest - 0.5));
        double grain = (trade == SettlementSpecialization.Farming ? 0.82 : Crafts.IsFarmGround(world, town) ? 0.95 : 1.15)
            * yield * crowd;
        if (trade == SettlementSpecialization.Fishing) grain = DetMath.Lerp(grain, 1.0, 0.3);

        // Whoever has grain when it is dear keeps it to be dearer still, and trading peoples are the best at it.
        double before = market?.Prices[(int)Good.Grain] ?? 1.0;
        if (before > HoardingFrom && harvest < 0.5)
        {
            grain += (before - HoardingFrom) * DetMath.Lerp(
                0.15, 0.5, world.ValuesFor(world.Civilizations[town.CivilizationId]).Mercantile);
        }

        bool ore = region.OreRichness >= Specializations.OreThreshold;
        double metal = trade == SettlementSpecialization.Mining ? 0.70 : ore ? 0.90 : 1.22;
        double cloth = trade is SettlementSpecialization.Crafts or SettlementSpecialization.Pastoral ? 0.82 : 1.05;

        // Wool and flax want the same weather as bread, and feel it less.
        cloth *= 1.0 + (0.5 * (0.5 - harvest));
        double salt = Crafts.HasSaltGround(region) ? 0.72 : trade == SettlementSpecialization.Fishing ? 1.35 : 1.18;
        double timber = Crafts.HasTimber(region) ? 0.80 * crowd : 1.28 * crowd;

        if (atWar)
        {
            grain *= WarGoods;
            metal *= WarIron;
            cloth *= WarGoods;
            salt *= WarGoods;
        }

        // What is not made here is dearer where no cart comes, and where it comes through robbers.
        double carried = (connected ? 1.0 : 1.15) * (1.0 + (0.35 * town.Banditry));
        if (metal > 1.0) metal *= carried;
        if (cloth > 1.0) cloth *= carried;
        if (salt > 1.0) salt *= carried;
        if (timber > 1.0) timber *= carried;
        if (grain > 1.0) grain *= carried;

        var prices = new[] { grain, metal, cloth, salt, timber };
        if (town.IsOccupied) for (int good = 0; good < prices.Length; good++) prices[good] *= Occupied;
        return prices;
    }

    private static PriceRow Row(int year, double[] prices, double level) => new(
        year,
        Percent(prices[(int)Good.Grain] * level),
        Percent(prices[(int)Good.Metal] * level),
        Percent(prices[(int)Good.Cloth] * level),
        Percent(prices[(int)Good.Salt] * level),
        Percent(prices[(int)Good.Timber] * level));

    private static int Percent(double price) => (int)((price * 100.0) + 0.5);

    /// <summary>What each realm paid, and whether the year was one to remember.</summary>
    private static void Average(WorldState world, MarketState state, bool[] fighting, int year)
    {
        int realms = world.Civilizations.Count;
        var sums = new double[realms][];
        var people = new double[realms];

        foreach (KeyValuePair<EntityId, TownMarket> entry in state.Towns)
        {
            Settlement town = world.Settlements[entry.Key];
            if (!town.IsActive || town.Tier < SettlementTier.Village) continue;

            int realm = town.CivilizationId.Index;
            double[] sum = sums[realm] ??= new double[Markets.Goods];
            for (int good = 0; good < Markets.Goods; good++) sum[good] += entry.Value.Prices[good] * town.Population;
            people[realm] += town.Population;
        }

        for (int i = 0; i < realms; i++)
        {
            if (sums[i] is not { } prices || people[i] <= 0.0) continue;

            Civilization realm = world.Civilizations[i];
            if (!state.Realms.TryGetValue(realm.Id, out RealmMarket? market))
            {
                market = new RealmMarket(year);
                state.Realms[realm.Id] = market;
            }

            for (int good = 0; good < Markets.Goods; good++) prices[good] /= people[i];
            market!.Rows.Add(Row(year, prices, market.Level));
            Note(world, realm, market, prices, fighting[i], year);
        }
    }

    private static void Note(
        WorldState world, Civilization realm, RealmMarket market, double[] prices, bool atWar, int year)
    {
        for (int good = 0; good < Markets.Goods; good++)
        {
            Shortage? open = market.Shortages.Find(one => one.To is null && (int)one.Good == good);
            double threshold = good == (int)Good.Grain ? DearBread : DearGoods;

            // Scarce in silver: a bad coin makes everything dear and nothing rare.
            if (open is null && prices[good] >= threshold) market.Shortages.Add(new Shortage((Good)good, year));
            else if (open is not null && prices[good] < PlentyAgain) open.To = year;
        }

        if (market.LastDearYear is int last && year - last < DearAgain) return;

        int worst = -1;
        double worstBy = 1.0;

        // People get used to a bad coin sooner than to an empty market.
        double felt = 1.0 + (0.5 * (market.Level - 1.0));
        for (int good = 0; good < Markets.Goods; good++)
        {
            double by = prices[good] * felt / (good == (int)Good.Grain ? DearBread : DearGoods);
            if (by < worstBy) continue;
            worst = good;
            worstBy = by;
        }

        if (worst < 0) return;

        market.LastDearYear = year;
        double paid = prices[worst] * market.Level;
        string cause = market.Level > 1.25 && prices[worst] < (worst == (int)Good.Grain ? DearBread : DearGoods) ? "and it was the coin that was bad"
            : atWar && worst != (int)Good.Grain ? "with the realm at war"
            : worst == (int)Good.Grain ? "after a poor harvest" : "with too few carts on the roads";
        world.Chronicle.Record(
            year, EventKind.DearYear, realm.Id, location: realm.CapitalId,
            data: Chronicle.Data(
                ("good", Names[worst]),
                ("times", paid >= 3.0 ? "three times" : paid >= 2.4 ? "two and a half times" : "twice"),
                ("cause", cause)));
    }

    // -----------------------------------------------------------------------
    // Coin
    // -----------------------------------------------------------------------

    private static void Mint(
        WorldState world, Civilization realm, RealmMarket market, bool atWar, int year, IRng rng)
    {
        RealmFortunes fortunes = realm.Fortunes;
        double want = (atWar ? 0.62 : 0.0)
            + (0.35 * fortunes.Weariness)
            + (0.30 * fortunes.Calamity)
            + (0.15 * Companies.PaidBy(world, realm.Id));
        market.Strain += StrainRate * (DetMath.Clamp01(want) - market.Strain);

        // A people struck coin once it had a town to strike it in and enough people to use it.
        if (market.CoinSince is null)
        {
            if (realm.Population < CoinPopulation || !world.Settlements.Contains(realm.CapitalId)
                || world.Settlements[realm.CapitalId].Tier < SettlementTier.Town)
            {
                return;
            }

            market.CoinSince = year;
        }

        market.Level += 0.3 * ((1.0 / market.Silver) - market.Level);
        market.Trust = Math.Min(0.4 + (0.6 * market.Silver), market.Trust + 0.02);

        // What a crown did to its coin is its author's to say, for a people with a written history.
        if (realm.CurrentRulerId.IsNone || world.History?.WardOf(realm.Id) is not null) return;

        CoinChange? last = market.Coin.Count == 0 ? null : market.Coin[^1];
        if (market.Strain > HardPressed && market.Silver > LeastSilver)
        {
            // A second time soon after the first is easier, and is part of the same story.
            double chance = DebasementChance * (market.Strain - HardPressed) / (1.0 - HardPressed);
            if (last is { Reform: false } && year - last.Value.Year < ToldAgain) chance *= 1.6;
            if (rng.Fork("debase").Chance(chance)) Debase(world, realm, market, last, atWar, year, rng);
            return;
        }

        if (market.Silver >= 0.95 || atWar || market.Strain > 0.35) return;
        if (last is not { Reform: false } bad || bad.RulerId == realm.CurrentRulerId) return;

        double will = ReformChance * DetMath.Lerp(0.5, 1.7, world.ValuesFor(realm).Mercantile);
        if (!rng.Fork("reform").Chance(will)) return;

        int first = bad.Year;
        for (int i = market.Coin.Count - 1; i >= 0 && !market.Coin[i].Reform; i--) first = market.Coin[i].Year;

        market.Silver = 1.0;
        market.Trust = Math.Min(1.0, market.Trust + 0.25);
        market.Coin.Add(new CoinChange(year, 1.0, true, realm.CurrentRulerId));
        Tell(world, realm, EventKind.CoinReformed, year, Chronicle.Data(("years", Chronicle.Years(year - first))));
    }

    private static void Debase(
        WorldState world, Civilization realm, RealmMarket market, CoinChange? last, bool atWar, int year, IRng rng)
    {
        market.Silver = Math.Max(LeastSilver, market.Silver * rng.NextDouble(0.62, 0.85));
        market.Trust = Math.Max(0.0, market.Trust - 0.25);
        market.Coin.Add(new CoinChange(year, market.Silver, false, realm.CurrentRulerId));

        // Whoever is paid in it thinks less of who struck it.
        foreach (EntityId other in new List<EntityId>(realm.Relations.Keys))
        {
            Civilization creditor = world.Civilizations[other];
            if (creditor.IsActive && creditor.Relations.ContainsKey(realm.Id)) Diplomacy.Nudge(creditor, realm, -0.05);
        }

        if (last is { Reform: false } before && year - before.Year < ToldAgain) return;

        Tell(world, realm, EventKind.CoinDebased, year, Chronicle.Data(
            ("worth", market.Silver >= 0.72 ? "three quarters of what it had been" : "two thirds of what it had been"),
            ("cause", atWar ? "to pay for the war" : "to pay for bad years")));
    }

    private static void Tell(WorldState world, Civilization realm, EventKind kind, int year, DetMap<string, string> data)
    {
        world.NamePerson(data, "ruler", realm.CurrentRulerId);
        world.Chronicle.Record(
            year, kind, realm.Id, location: realm.CapitalId, extra: new[] { realm.CurrentRulerId }, data: data);
    }

    // -----------------------------------------------------------------------
    // Markets that fail
    // -----------------------------------------------------------------------

    /// <summary>Counts the good years of each market, and the silent ones after them.</summary>
    private static void Trade(WorldState world, MarketState state, int[] roads, bool[] fighting, int year)
    {
        foreach (KeyValuePair<EntityId, TownMarket> entry in state.Towns)
        {
            Settlement town = world.Settlements[entry.Key];
            TownMarket market = entry.Value;
            if (!town.IsActive) continue;

            int open = roads[town.Id.Index];
            if (open > 0)
            {
                market.YearsSilent = 0;
                if (open >= 2 || town.Specialization == SettlementSpecialization.Trade) market.YearsBusy++;
                continue;
            }

            if (market.YearsBusy < BusyBefore || ++market.YearsSilent < SilentFor) continue;

            market.YearsBusy = 0;
            market.YearsSilent = 0;
            Ruin(world, state, town, market, fighting[town.CivilizationId.Index], year);
        }
    }

    private static void Ruin(
        WorldState world, MarketState state, Settlement town, TownMarket market, bool atWar, int year)
    {
        market.RuinedYears.Add(year);

        // Nobody dies of it. The town counts it among its bad years all the same.
        town.Fortunes.Suffered(town.Population / 25, town.Population);

        EntityId merchant = EntityId.None;
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.Occupation != Occupation.Merchant || world.ResidenceOf(figure) != town.Id) continue;

            LifeStories.Remember(
                figure, MemoryKind.Hardship, year, EventKind.MarketRuined, town.Id, town.Id, intensity: 0.7);
            if (merchant.IsNone) merchant = figure.Id;
        }

        double trust = state.Realms.TryGetValue(town.CivilizationId, out RealmMarket? realm) ? realm!.Trust : 1.0;
        string cause = atWar ? "its roads closed by war"
            : trust < 0.55 ? "nobody taking its coin any more"
            : town.Banditry > 0.35 ? "its roads left to robbers"
            : "no cart having come for years";
        world.Chronicle.Record(
            year, EventKind.MarketRuined, town.Id, obj: merchant, location: town.CivilizationId,
            data: Chronicle.Data(("cause", cause)));
    }
}
