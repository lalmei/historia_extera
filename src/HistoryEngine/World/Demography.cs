using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>The people of one town: their ages, and why there are more or fewer of them.</summary>
public sealed class TownPeople
{
    /// <summary>Shares of the people under 1, from 1 to 14, from 15 to 59, and of 60 or more.</summary>
    public double[] Ages { get; } = { 0.035, 0.29, 0.615, 0.06 };

    /// <summary>Those of the year that is running.</summary>
    public PeopleRow Now { get; internal set; }

    /// <summary>One row for every ten years, the last one still open.</summary>
    public List<PeopleRow> Rows { get; } = new();

    /// <summary>Who came and who was born since it was founded.</summary>
    public int Came { get; internal set; }

    public int Born { get; internal set; }

    /// <summary>What its own births and deaths added, and what moves added, since it was founded.</summary>
    internal long ByBirths { get; set; }

    internal long ByMoves { get; set; }

    /// <summary>How many it had when the last year was counted. Null before the first.</summary>
    public int? Counted { get; internal set; }

    public bool GrewByArrivals { get; internal set; }
}

/// <summary>Why the number of people changed, from <paramref name="Year"/> on.</summary>
/// <param name="Other">What war, plague, disaster, founding and everything else outside the yearly count did, lost or gained.</param>
public readonly record struct PeopleRow(int Year, int Births, int Deaths, int Arrivals, int Departures, int Other)
{
    /// <summary>What it all adds up to.</summary>
    public int Change => Births - Deaths + Arrivals - Departures + Other;

    internal PeopleRow Plus(PeopleRow one) => this with
    {
        Births = Births + one.Births, Deaths = Deaths + one.Deaths, Arrivals = Arrivals + one.Arrivals,
        Departures = Departures + one.Departures, Other = Other + one.Other,
    };
}

/// <summary>What the apothecaries of a town change, with <see cref="WorldFeatures.BirthsAndDeaths"/> only (#429).</summary>
/// <remarks>Without the feature they change nothing, on purpose: see <see cref="Apothecaries"/>. With it they help a little, most at a birth and with
/// a wound, and hardly in a plague.</remarks>
internal static class Care
{
    internal const double Daily = 0.98, Childbed = 0.75, Wound = 0.85, Plague = 0.98;

    /// <summary>What is left of a risk in this town, or all of it where nobody knows the craft.</summary>
    internal static double In(WorldState world, EntityId town, double helped) =>
        world.Config.Features.HasFlag(WorldFeatures.BirthsAndDeaths) && !town.IsNone && world.Settlements.Contains(town)
        && world.Settlements[town].IsActive && Crafts.Supports(world, world.Settlements[town], Craft.Apothecary) ? helped : 1.0;
}

/// <summary>
/// Births, deaths, and people who move from one town to another (#429). Runs only with <see cref="WorldFeatures.BirthsAndDeaths"/>.
/// </summary>
/// <remarks>
/// <para><b>Nobody appears from nothing, but for the first century.</b> A town grows by its own births, slowly, and by those who come from
/// other towns, which lose them. In the first hundred years some also come from the land outside the realms.</para>
/// <para><b>The rates of a child are those of a child the chronicle follows.</b> <see cref="Mortality"/> is what both read. 27% die before
/// they are 1 and 46% before 15, the means of the historical populations in Volk and Atkinson (2013).</para>
/// </remarks>
public sealed class Demography
{
    internal const double InfantDeaths = 0.269;

    /// <summary>Yearly risk between 1 and 14. With the first year it leaves 53.8% alive at 15.</summary>
    internal const double ChildDeaths = 0.0217;

    private const double AdultDeaths = 0.0120, OldDeaths = 0.075;

    /// <summary>A mother's risk at each birth: the mean of about 12 in 1,000 in English parishes from 1550 to 1800, and a little more for the towns.</summary>
    internal const double ChildbedRisk = 0.015;

    /// <summary>What crowding, water and sickness add to every risk of death.</summary>
    private const double TownToll = 1.12, CityToll = 1.35;

    /// <summary>How much faster a place fills again when it has lost many of its people.</summary>
    private const double Recovery = 1.0;

    /// <summary>Those who leave a village that has room for them, and those who leave a full one, on top of what it cannot keep.</summary>
    private const double Restless = 0.003, Full = 0.35;

    /// <summary>How fast a place that cannot feed its people loses them, and the part of these that dies.</summary>
    private const double Shed = 0.19, Starve = 0.40;

    /// <summary>A place sows for the people it has, however much land lies around it. So a failed harvest is felt in a village with room to spare as
    /// well: at worst like this many too many.</summary>
    private const double Dearth = 0.26;

    /// <summary>Of its people, the most a place takes in in a year.</summary>
    private const double Welcome = 0.05;

    /// <summary>How long and how fast people come from the land outside the realms.</summary>
    private const int WildYears = 100;
    private const double Wild = 0.025;

    /// <summary>Beyond this nobody moves, and at this distance half as many do.</summary>
    private const double Farthest = 1800.0, Near = 500.0;

    private const int RowYears = 10, GreatTown = 1000;

    public DetMap<EntityId, TownPeople> Towns { get; } = new();

    /// <summary>Who has left a town this year, by settlement: for somewhere better if there is one, and for anywhere at all.</summary>
    private int[] _may = Array.Empty<int>(), _must = Array.Empty<int>();
    private double[] _room = Array.Empty<double>();

    // ---- The rates ----

    /// <summary>The yearly risk of death at an age, for the people the chronicle follows.</summary>
    /// <remarks>The chronicle counts a year at its first day: at 1 it asks about the year since birth, which is the dangerous one.</remarks>
    internal static double Mortality(int age, double usual) => age < 1 ? 0.0 : age == 1 ? InfantDeaths : age <= 5 ? 0.055 : age <= 15 ? 0.008 : usual;

    internal static double Toll(WorldState world, Settlement town) =>
        (town.Tier switch { SettlementTier.City => CityToll, SettlementTier.Town => TownToll, _ => 1.0 }) * Care.In(world, town.Id, Care.Daily);

    /// <summary>Births for each grown person that make a village grow at the pace of the world.</summary>
    private static double Fertility(WorldState world) =>
        ((world.Config.NaturalGrowth / 1000.0) + 0.0285) / 0.60;

    /// <summary>The rows of a town with what has happened since the last count, so that they add up to its people.</summary>
    internal IReadOnlyList<PeopleRow> RowsOf(Settlement town)
    {
        TownPeople people = Towns[town.Id];
        int since = town.Population - (people.Counted ?? 0), last = people.Rows.Count - 1;
        if (since == 0 || last < 0) return people.Rows;
        var rows = people.Rows.ToList();
        rows[last] = rows[last] with { Other = rows[last].Other + since };
        return rows;
    }

    // ---- One year ----

    internal void Begin(WorldState world)
    {
        int count = world.Settlements.Count;
        _may = new int[count];
        _must = new int[count];
        _room = new double[count];
    }

    /// <summary>
    /// The births and deaths of a town, and who makes up their mind to leave.
    /// </summary>
    /// <returns>How many the lack of food killed, and how many it sent away.</returns>
    internal (int Dead, int Gone) Live(WorldState world, Settlement town, SettlementSupport support, double harvest, int year, IRng rng)
    {
        if (!Towns.TryGetValue(town.Id, out TownPeople? people)) Towns[town.Id] = people = new TownPeople();
        int before = town.Population;
        double capacity = support.Capacity;
        var row = new PeopleRow(year, 0, 0, 0, 0, before - (people!.Counted ?? 0));

        double[] ages = people.Ages;
        double toll = Toll(world, town), room = 1.0 - (before / capacity);
        if (HarvestModel.IsFamine(harvest))
        {
            double fields = DetMath.Clamp01(support.FromLand / capacity);
            room = Math.Min(room, -Dearth * fields * (1.0 - (harvest / HarvestModel.Famine)));
        }

        // A place that lost many marries young and buries fewer. A full one marries late.
        double fertile = before < town.PeakPopulation * 0.75 && room > 0.2 ? Recovery * (world.Config.NaturalGrowth / 1000.0) / 0.60 : 0.0;
        double births = before * ages[2] * (Fertility(world) + fertile) * (room < 0.0 ? 0.9 : 1.0);

        // The young ones of a year are its births, less those it buried.
        double infants = births * Math.Min(0.6, InfantDeaths * toll);
        double children = before * ages[1] * ChildDeaths * toll, grown = before * ages[2] * AdultDeaths * toll;
        double old = before * ages[3] * OldDeaths * toll, mothers = births * ChildbedRisk * Care.In(world, town.Id, Care.Childbed);
        int born = Round(births, rng), died = Round(infants + children + grown + old + mothers, rng);

        int starved = 0;
        double leaving = before * Restless;
        if (room < 0.0)
        {
            double shed = before * Math.Min(0.5, Shed * -room);
            starved = Round(shed * Starve, rng);
            _must[town.Id.Index] = Math.Min(before, Round(shed * (1.0 - Starve), rng));
        }

        // What a full place cannot settle goes elsewhere.
        if (room < Full) leaving += Math.Max(0, born - died) * DetMath.Clamp01((Full - room) / Full);
        _may[town.Id.Index] = Round(leaving, rng);

        Grow(ages, before, births - infants, children, grown + mothers, old);
        died = Math.Min(before + born, died);
        starved = Math.Min(before + born - died, starved);
        town.Population = before + born - died - starved;
        people.Now = row with { Births = born, Deaths = died + starved };
        people.Born += born;
        _room[town.Id.Index] = Math.Max(0.0, capacity - town.Population);
        return (starved, _must[town.Id.Index]);
    }

    /// <summary>The dead of a famine who will only die when the stores are eaten. They count when they do.</summary>
    internal void Spare(Settlement town, int spared)
    {
        TownPeople people = Towns[town.Id];
        people.Now = people.Now with { Deaths = people.Now.Deaths - spared };
        town.Population += spared;
    }

    /// <summary>Everybody a year older, as shares of the whole.</summary>
    private static void Grow(double[] ages, int people, double kept, double children, double grown, double old)
    {
        if (people <= 0) return;
        double infants = ages[0] * people, young = ages[1] * people, adults = ages[2] * people, aged = ages[3] * people;
        double next = kept, child = Math.Max(0.0, young + infants - (young / 14.0) - children);
        double adult = Math.Max(0.0, adults + (young / 14.0) - (adults * Aging) - grown), elder = Math.Max(0.0, aged + (adults * Aging) - old);
        double all = next + child + adult + elder;
        if (all <= 0.0) return;
        (ages[0], ages[1], ages[2], ages[3]) = (next / all, child / all, adult / all, elder / all);
    }

    /// <summary>The part of the grown people who turn 60 in a year.</summary>
    private const double Aging = 0.011;

    /// <summary>Those who left go where there is room, near, and best of all to a town.</summary>
    internal void Move(WorldState world, int year, IRng rng)
    {
        int count = _may.Length;
        var pull = new double[count];
        var open = new double[count];
        var came = new int[count];
        for (int i = 0; i < count; i++)
        {
            Settlement town = world.Settlements[i];
            if (!town.IsActive || _room[i] < 1.0) continue;

            open[i] = Math.Min(_room[i] * 0.3, (town.Population * Welcome) + 6.0);
            pull[i] = open[i] * (town.IsCapital ? 1.5 : 1.0) * town.Tier switch
            {
                SettlementTier.City => 2.5, SettlementTier.Town => 1.7, SettlementTier.Village => 1.0, _ => 0.8,
            };
        }

        var weight = new double[count];
        for (int from = 0; from < count; from++)
        {
            int leaving = _may[from] + _must[from];
            if (leaving == 0) continue;

            Settlement home = world.Settlements[from];
            Civilization realm = world.Civilizations[home.CivilizationId];
            double all = 0.0;
            for (int to = 0; to < count; to++)
            {
                weight[to] = to == from || open[to] < 1.0 ? 0.0 : pull[to] * Reach(world, realm, home, world.Settlements[to]);
                all += weight[to];
            }

            int gone = 0;
            if (all > 0.0)
            {
                // Shared out as a running sum, so that nobody is lost to rounding.
                double sum = 0.0;
                int told = 0;
                for (int to = 0; to < count; to++)
                {
                    if (weight[to] <= 0.0) continue;
                    sum += weight[to];
                    int until = (int)((leaving * sum / all) + 0.5);
                    int here = Math.Min(until - told, (int)open[to]);
                    told = until;
                    if (here <= 0) continue;
                    open[to] -= here;
                    came[to] += here;
                    gone += here;
                }
            }

            // Those who only wished to leave stay. Those who had to go to the wild.
            gone = Math.Max(gone, Math.Min(_must[from], leaving));
            gone = Math.Min(gone, home.Population);
            home.Population -= gone;
            TownPeople people = Towns[home.Id];
            people.Now = people.Now with { Departures = gone };
        }

        int age = year - world.StartYear;
        for (int i = 0; i < count; i++)
        {
            Settlement town = world.Settlements[i];
            if (!town.IsActive || !Towns.TryGetValue(town.Id, out TownPeople? people)) continue;

            if (age < WildYears && open[i] >= 1.0)
            {
                double free = DetMath.Clamp01(_room[i] / (_room[i] + town.Population));
                came[i] += Math.Min((int)open[i], Round(town.Population * Wild * free * (1.0 - (age / (double)WildYears)), rng));
            }

            town.Population += came[i];
            people!.Came += came[i];
            people.Now = people.Now with { Arrivals = came[i] };
            Count(world, town, people, year);
        }
    }

    private static double Reach(WorldState world, Civilization realm, Settlement home, Settlement other)
    {
        double distance = world.Distance(home.X, home.Z, other.X, other.Z);
        if (distance > Farthest) return 0.0;
        double welcome = 1.0;
        if (other.CivilizationId != realm.Id)
        {
            if (Diplomacy.Closed(world, realm.Id, other.CivilizationId)) return 0.0;
            welcome = 0.2;
        }

        double far = distance / Near;
        return welcome / (1.0 + (far * far));
    }

    private void Count(WorldState world, Settlement town, TownPeople people, int year)
    {
        people.Counted = town.Population;
        people.ByBirths += people.Now.Births - people.Now.Deaths;
        people.ByMoves += people.Now.Arrivals - people.Now.Departures;
        if (people.Rows.Count == 0 || year % RowYears == 0) people.Rows.Add(people.Now);
        else people.Rows[people.Rows.Count - 1] = people.Rows[people.Rows.Count - 1].Plus(people.Now);

        if (people.GrewByArrivals || town.Population < GreatTown) return;
        people.GrewByArrivals = true;
        if (people.ByMoves > people.ByBirths) world.Chronicle.Record(year, EventKind.GrewByArrivals, town.Id, obj: town.CivilizationId, location: town.RegionId);
    }

    private static int Round(double exact, IRng rng)
    {
        int whole = (int)exact;
        return rng.Chance(exact - whole) ? whole + 1 : whole;
    }
}
