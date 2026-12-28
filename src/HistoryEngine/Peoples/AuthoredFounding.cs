using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>
/// Finds each authored people a homeland, and keeps it for those who appear later.
/// </summary>
/// <remarks>
/// <para>Homelands are all chosen before anyone is founded. A people that appears in the sixth
/// century would otherwise find its country taken by whoever came first, and the author's map would
/// depend on how fast a neighbour happened to grow.</para>
///
/// <para>A wish the world cannot meet is relaxed one step at a time and reported in
/// <see cref="Notes"/>, never refused: the author chose the peoples and the seed chose the land, and
/// a near miss they are told about is worth more than no world.</para>
/// </remarks>
public sealed class AuthoredFounding
{
    /// <summary>What an ordinary homeland must offer. Same line the rolled peoples are held to.</summary>
    private const double GoodGround = 0.25;

    /// <summary>What a people that asked for harsh country will put up with.</summary>
    private const double HarshGround = 0.05;

    /// <summary>What each place down an author's list of climates costs a region.</summary>
    private const double PreferenceStep = 0.6;

    private readonly PeoplePack _pack;
    private readonly List<Arrival> _arrivals = new();
    private readonly HashSet<EntityId> _reserved = new();
    private readonly List<string> _notes = new();
    private readonly EntityId[] _realms;
    private readonly List<EntityId> _small = new();

    /// <param name="People">None for a small realm of the earlier populations.</param>
    private sealed record Arrival(int Index, AuthoredPeople? People, Region Homeland, int Year);

    private AuthoredFounding(PeoplePack pack)
    {
        _pack = pack;
        TradeTable = pack.Trades?.Table() ?? TownTrades.Standard;
        _realms = new EntityId[pack.Peoples.Count];
        for (int i = 0; i < _realms.Length; i++) _realms[i] = EntityId.None;
    }

    internal PeoplePack Pack => _pack;

    /// <summary>The trades of the towns, as the pack changes them.</summary>
    internal TradeTable TradeTable { get; }

    /// <summary>Wishes the world could not meet, in plain words.</summary>
    public IReadOnlyList<string> Notes => _notes;

    /// <summary>Where these peoples came from, when the pack says what was there before.</summary>
    public Ancestry? Ancestry { get; private set; }

    /// <summary>Those who lived there before any realm, in a world with <see cref="WorldConfig.EarlyCenturies"/>.</summary>
    public EarlyCenturies? Early { get; private set; }

    /// <summary>The realm founded for a line of descent, in the order of <see cref="Ancestry.Descents"/>.</summary>
    internal EntityId RealmAt(int descent)
    {
        if (descent < _realms.Length) return _realms[descent];
        descent -= _realms.Length;
        return descent < _small.Count ? _small[descent] : EntityId.None;
    }

    /// <summary>What a small realm of the earlier populations settles before it is content.</summary>
    public const int SmallRealmRegions = 6;

    /// <summary>Whether a realm will not settle more land. It may still win some in a war.</summary>
    internal bool HasEnough(Civilization realm) =>
        realm.TerritoryRegionIds.Count >= SmallRealmRegions && _small.Contains(realm.Id);

    /// <summary>Whether a region is being kept for a people that has not appeared yet.</summary>
    public bool Holds(Region region) => _reserved.Contains(region.Id);

    /// <summary>The realm a people of the pack was founded as, or none before it appears.</summary>
    public EntityId RealmOf(string peopleId)
    {
        for (int i = 0; i < _realms.Length; i++)
        {
            if (_pack.Peoples[i].Id == peopleId) return _realms[i];
        }

        return EntityId.None;
    }

    /// <summary>Whether this is the realm of a people the pack describes.</summary>
    internal bool IsWritten(EntityId realm) => !realm.IsNone && Array.IndexOf(_realms, realm) >= 0;

    /// <summary>How its author says a written people lives.</summary>
    internal PeopleWay? WayOf(EntityId realm) => IsWritten(realm) ? _pack.Peoples[Array.IndexOf(_realms, realm)].Way : null;

    /// <summary>What an author said this town is known for, when it is a written people's first capital.</summary>
    internal SettlementSpecialization? KnownFor(Settlement town)
    {
        for (int i = 0; i < _realms.Length; i++)
        {
            AuthoredPeople people = _pack.Peoples[i];
            if (_realms[i] == town.FoundedBy && people.Capital == town.Name) return people.CapitalKnownFor;
        }

        return null;
    }

    /// <summary>Chooses every homeland, in the order the pack lists the peoples.</summary>
    internal static AuthoredFounding Plan(WorldState world, PeoplePack pack)
    {
        var plan = new AuthoredFounding(pack);
        var taken = new List<Region>();

        for (int i = 0; i < pack.Peoples.Count; i++)
        {
            AuthoredPeople people = pack.Peoples[i];
            Region home = plan.ChooseDryHomeland(world, people, taken);
            taken.Add(home);

            int start = world.Config.StartYear;
            int year = people.Appears is { } before ? world.EndYear - before + 1 : start;
            if (year < start)
            {
                plan._notes.Add(
                    $"{people.Name}: appears {people.Appears} years before the end, but the run is " +
                    $"{world.Config.Years} years long; founded in the first year instead");
                year = start;
            }

            plan._arrivals.Add(new Arrival(i, people, home, year));

            if (year > start) plan.Reserve(home);
        }

        plan.Ancestry = Ancestry.Plan(world, pack, taken, plan._notes);
        if (plan.Ancestry is null) return plan;

        // The small realms wait for the first of the written peoples.
        int first = plan._arrivals[0].Year;
        foreach (Arrival arrival in plan._arrivals) first = Math.Min(first, arrival.Year);
        for (int i = pack.Peoples.Count; i < plan.Ancestry.Descents.Count; i++)
        {
            Region home = plan.Ancestry.Descents[i].Homeland;
            plan._arrivals.Add(new Arrival(i, null, home, first));
            if (first > world.Config.StartYear) plan.Reserve(home);
        }

        // Once every country that waits for a people is known.
        if (world.Config.EarlyCenturies) plan.Early = new EarlyCenturies(world, plan, plan.Ancestry.Before);
        return plan;
    }

    private void Reserve(Region home)
    {
        _reserved.Add(home.Id);
        foreach (EntityId next in home.AdjacentRegions) _reserved.Add(next);
    }

    /// <summary>The homelands already spoken for, so rolled peoples keep their distance.</summary>
    internal List<Region> Homelands()
    {
        var homes = new List<Region>(_arrivals.Count);
        foreach (Arrival arrival in _arrivals) homes.Add(arrival.Homeland);
        return homes;
    }

    /// <summary>Founds whoever appears in <paramref name="year"/>.</summary>
    internal void Open(WorldState world, int year)
    {
        foreach (Arrival arrival in _arrivals)
        {
            if (arrival.Year != year) continue;

            _reserved.Remove(arrival.Homeland.Id);
            foreach (EntityId next in arrival.Homeland.AdjacentRegions) _reserved.Remove(next);

            // Two late peoples may share a border country; what one frees the other still needs.
            foreach (Arrival later in _arrivals)
            {
                if (later.Year <= year) continue;
                Reserve(later.Homeland);
            }

            Civilization realm = WorldBuilder.FoundCivilization(
                world, arrival.Homeland, year, arrival.People, arrival.People is null ? Ancestry.SmallRealm : null);
            if (arrival.People is null)
            {
                _small.Add(realm.Id);
                continue;
            }

            _realms[arrival.Index] = realm.Id;
            Introduce(world, arrival.Index);
        }

        Ancestry?.Follow(world, year);
    }

    /// <summary>Sets the opinions the pack gives between this people and those already here.</summary>
    private void Introduce(WorldState world, int index)
    {
        string id = _pack.Peoples[index].Id;
        foreach (AuthoredRelation relation in _pack.Relations)
        {
            if (relation.From != id && relation.To != id) continue;

            EntityId from = RealmOf(relation.From);
            EntityId to = RealmOf(relation.To);
            if (from.IsNone || to.IsNone) continue;

            Diplomacy.SetRelation(world.Civilizations[from], world.Civilizations[to], relation.Opinion);
        }
    }

    /// <summary>A homeland that turns out to be under water is struck off and the choice made again.</summary>
    private Region ChooseDryHomeland(WorldState world, AuthoredPeople people, List<Region> taken)
    {
        while (true)
        {
            int notes = _notes.Count;
            Region home = ChooseHomeland(world, people, taken);
            if (!WorldBuilder.IsDrowned(world, home)) return home;

            home.FoundUnderWater(world.Terrain);
            _notes.RemoveRange(notes, _notes.Count - notes);
        }
    }

    private Region ChooseHomeland(WorldState world, AuthoredPeople people, List<Region> taken)
    {
        AuthoredHomeland wish = people.Homeland ?? new AuthoredHomeland();

        if (wish.X is { } x && wish.Z is { } z) return Nearest(world, people, x, z, taken);

        // Loosened in the order an author would mind least: the exact shore or river first, then the
        // latitude, and the climate last, because the climate is what the rest of a people is about.
        for (int step = 0; step < 4; step++)
        {
            bool details = step < 1;
            bool latitude = step < 2;
            bool climate = step < 3;
            double floor = climate && wish.Biomes.Count > 0 ? HarshGround : GoodGround;

            Region? found = Best(world, wish, taken, details, latitude, climate, floor);
            if (found is null) continue;

            if (step > 0)
            {
                string gave = !climate ? "climate" : !latitude ? "latitude" : "coast or river";
                _notes.Add($"{people.Name}: no homeland with the wanted {gave}; settled in {found.Biome}");
            }

            return found;
        }

        Region? any = Best(world, wish, taken, false, false, false, double.Epsilon);
        if (any is null)
        {
            throw new UninhabitableWorldException(
                $"This world has no habitable region left for {people.Name}. Try another seed or a larger world.");
        }

        _notes.Add($"{people.Name}: no good land left; settled on poor ground in {any.Biome}");
        return any;
    }

    private static Region? Best(
        WorldState world,
        AuthoredHomeland wish,
        List<Region> taken,
        bool details,
        bool latitude,
        bool climate,
        double floor)
    {
        double reach = world.Config.WorldSize;
        Region? best = null;
        double bestScore = double.NegativeInfinity;

        foreach (Region region in world.Regions)
        {
            if (!region.IsLand || region.Habitability < floor || Crowded(region, taken)) continue;
            if (climate && wish.Biomes.Count > 0 && !Among(wish.Biomes, region.Biome)) continue;

            if (latitude && wish.Latitude is { } band)
            {
                double at = (region.CenterZ - world.Config.Bounds.MinZ) / (double)world.Config.Bounds.Height;
                if (at < band[0] || at > band[1]) continue;
            }

            if (details)
            {
                if (wish.Coastal is { } coastal && region.IsCoastal != coastal) continue;
                if (wish.River is { } river && region.HasRiver != river) continue;
            }

            // Good ground, in the middle of country like it, and away from the others.
            double score = region.Habitability;

            // The list is in order of preference. A step down it has to cost more than the richer
            // soil it usually buys, or a desert people is always seated in the nearest meadow.
            if (climate) score -= PreferenceStep * Math.Max(0, Rank(wish.Biomes, region.Biome));

            if (wish.Biomes.Count > 0 && region.AdjacentRegions.Count > 0)
            {
                int alike = 0;
                foreach (EntityId next in region.AdjacentRegions)
                {
                    if (Among(wish.Biomes, world.Regions[next].Biome)) alike++;
                }

                score += 0.4 * alike / region.AdjacentRegions.Count;
            }

            foreach (Region other in taken)
            {
                double distance = DetMath.Sqrt(world.DistanceSquared(
                    region.CenterX, region.CenterZ, other.CenterX, other.CenterZ));
                score -= 0.5 * DetMath.InverseLerp(reach * 0.25, 0.0, distance);
            }

            // Regions are walked in id order, so the first of equals wins every time.
            if (score > bestScore)
            {
                bestScore = score;
                best = region;
            }
        }

        return best;
    }

    private Region Nearest(WorldState world, AuthoredPeople people, int x, int z, List<Region> taken)
    {
        Region? best = null;
        double bestDistance = double.PositiveInfinity;

        foreach (Region region in world.Regions)
        {
            if (!region.IsLand || region.Habitability <= 0.0 || taken.Contains(region)) continue;

            double distance = region.Bounds.Contains(x, z)
                ? -1.0
                : world.DistanceSquared(region.CenterX, region.CenterZ, x, z);
            if (distance >= bestDistance) continue;

            bestDistance = distance;
            best = region;
        }

        if (best is null)
        {
            throw new UninhabitableWorldException($"This world has no habitable region for {people.Name}.");
        }

        if (bestDistance >= 0.0)
        {
            _notes.Add($"{people.Name}: nobody can live at {x}, {z}; settled in the nearest region that allows it");
        }

        return best;
    }

    private static bool Crowded(Region region, List<Region> taken)
    {
        foreach (Region other in taken)
        {
            if (other.Id == region.Id || other.AdjacentRegions.Contains(region.Id)) return true;
        }

        return false;
    }

    private static bool Among(IReadOnlyList<Biome> wanted, Biome biome) => Rank(wanted, biome) >= 0;

    private static int Rank(IReadOnlyList<Biome> wanted, Biome biome)
    {
        for (int i = 0; i < wanted.Count; i++)
        {
            if (wanted[i] == biome) return i;
        }

        return -1;
    }
}
