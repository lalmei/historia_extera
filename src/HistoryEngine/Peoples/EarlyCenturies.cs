using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>How a group of the earlier populations stopped being one.</summary>
public enum EarlyEnd
{
    /// <summary>A realm took the country it lived in.</summary>
    Joined,

    /// <summary>Too few were left, and they went to live with a neighbouring group.</summary>
    Merged,

    Died,

    /// <summary>It parted into two others, which name it as their parent.</summary>
    Split,

    /// <summary>It went where nobody follows it. Only with <see cref="WorldFeatures.FirstPeoples"/>.</summary>
    Left,

    /// <summary>It moved into the town it traded with. Only with <see cref="WorldFeatures.Contact"/>.</summary>
    Settled,
}

/// <summary>What brings people back to the same spot.</summary>
public enum MeetingKind
{
    Ford,
    Shore,
    Passage,
    Border,
    Spring,
}

public enum MeetingSeason
{
    Spring,
    Summer,
    Autumn,
    Winter,
}

public enum MonumentKind
{
    StandingStones,
    PaintedCave,
    Mound,
    CarvedRock,
}

/// <summary>Where a group lived from a year until its next stay.</summary>
/// <param name="X">From 0 at the west edge to 1, in ten-thousandths.</param>
/// <remarks>Decimal, because the export keeps only three places of a double and a camp needs four.</remarks>
public sealed record EarlyStay(int Year, decimal X, decimal Z, int People);

public sealed record EarlyMonument(MonumentKind Kind, int Year);

/// <summary>
/// The first centuries of a history, among those who lived on the land before any realm.
/// </summary>
/// <remarks>
/// <para>Takes over the populations of <see cref="Prehistory.Places"/> and follows them year by year, as
/// groups of some forty-five people, until a realm takes the country each lives in.</para>
///
/// <para><b>It reads the history and never writes it.</b> Every draw comes from a stream of its own, and
/// nothing here is seen by another system: no town, border or opinion depends on it. What it has to tell
/// is kept apart until the run is over and then put in its place in the chronicle, so that no book written
/// in the world reads otherwise. A world is therefore the same with and without it, apart from what is
/// told here and the numbers of the entries.</para>
///
/// <para>With <see cref="WorldFeatures.FirstPeoples"/> the groups also learn, leave and form tribes; see the other
/// half of this class.</para>
///
/// <para>Nothing is said of a country kept for a people that has not appeared yet: what happened there is
/// its author's to tell.</para>
/// </remarks>
public sealed partial class EarlyCenturies
{
    /// <summary>People shown for a place of the middle size. The chronicle counts the people of towns, not of countries.</summary>
    public const int PeopleOfAPlace = 100;

    public const int FewestPeople = 12;

    private const int GroupSize = 45;
    private const int MostGroups = 5;

    /// <summary>A group this large has more mouths than one camp can feed.</summary>
    private const int Crowded = 90;

    /// <summary>Below this a group cannot marry and hunt on its own.</summary>
    private const int TooFew = 14;

    private const int Doomed = 10;

    /// <summary>Grid steps around a meeting place from which people come to it.</summary>
    private const int MeetingReach = 4;

    /// <summary>Grid steps between two meeting places.</summary>
    private const int MeetingsApart = 5;

    /// <summary>How far from its lattice point, in world units, a camp may stand: under half a step, so still on its land.</summary>
    private const int Astray = 20;

    public sealed class Group
    {
        internal Group(int id, int? parent, int culture, WayOfLife life, int year)
        {
            Id = id;
            Parent = parent;
            Culture = culture;
            Life = life;
            Born = life;
            LifeAtFirst = life;
            FromYear = year;
        }

        public int Id { get; }

        public int? Parent { get; }

        /// <summary>One of <see cref="Prehistory.Cultures"/>.</summary>
        public int Culture { get; }

        /// <summary>What it lives on now.</summary>
        public WayOfLife Life { get; internal set; }

        /// <summary>What it lived on in its first year.</summary>
        public WayOfLife LifeAtFirst { get; }

        /// <summary>What those it comes from lived on when the history began.</summary>
        internal WayOfLife Born { get; set; }

        public int FromYear { get; }

        /// <summary>The year it ended, or null while it lives.</summary>
        public int? ToYear { get; internal set; }

        public EarlyEnd? End { get; internal set; }

        /// <summary>The realm whose country it became.</summary>
        public EntityId? Realm { get; internal set; }

        /// <summary>The group that took it in.</summary>
        public int? Into { get; internal set; }

        /// <summary>Why it merged, died out or left. Null without <see cref="WorldFeatures.FirstPeoples"/>, as are the next two.</summary>
        public EarlyCause? Cause { get; internal set; }

        public EarlyTemper Temper { get; internal set; }

        /// <summary>The town it moved into.</summary>
        public EntityId? Home { get; internal set; }

        /// <summary>Those who fled a town and came to live with it, oldest first. In its first year: those it was made of.</summary>
        public IReadOnlyList<EarlyGuests> Guests => Took;

        /// <summary>Oldest first.</summary>
        public IReadOnlyList<EarlyLesson> Lessons => Learned;

        public IReadOnlyList<EarlyStay> Stays => Kept;

        internal List<EarlyLesson> Learned { get; } = new();

        internal List<EarlyGuests> Took { get; } = new();

        internal bool KnowsRemedies { get; set; }

        /// <summary>The town it trades with now.</summary>
        internal Tie? Tied { get; set; }

        internal Tribe? Tribe { get; set; }

        /// <summary>The nearest realm, when one is within reach, and how many steps away it is.</summary>
        internal EntityId? Near { get; set; }

        internal int Away { get; set; } = int.MaxValue;

        /// <summary>The year since when nobody lives within reach, or null.</summary>
        internal int? Alone { get; set; }

        internal EarlyCause? Blow { get; set; }

        internal int BlowYear { get; set; }

        internal List<EarlyStay> Kept { get; } = new();

        internal int People { get; set; }

        internal int Country { get; set; }

        internal int Node { get; set; }

        internal int MovesIn { get; set; }

        internal bool Lives => ToYear is null;
    }

    public sealed class Meeting
    {
        internal Meeting(int id, MeetingKind kind, MeetingSeason season, int node, decimal x, decimal z, int year)
        {
            Id = id;
            Kind = kind;
            Season = season;
            Node = node;
            X = x;
            Z = z;
            FromYear = year;
        }

        public int Id { get; }

        public MeetingKind Kind { get; }

        public MeetingSeason Season { get; }

        public decimal X { get; }

        public decimal Z { get; }

        public int FromYear { get; }

        public int? ToYear { get; internal set; }

        /// <summary>Everyone who ever came, by ascending id.</summary>
        public IReadOnlyCollection<int> Groups => Came;

        public EarlyMonument? Monument { get; internal set; }

        internal SortedSet<int> Came { get; } = new();

        internal int Node { get; }

        internal int Lonely { get; set; }
    }

    /// <summary>The country of one ancient place: what it can feed, and the lattice points one can live at.</summary>
    private sealed class Country
    {
        public required int[] Nodes { get; init; }

        /// <summary>The countries next to it, nearest first.</summary>
        public int[] Beside { get; set; } = Array.Empty<int>();

        public required int Feeds { get; init; }

        /// <summary>What is left of that once realms have taken their part, and what its people know to make of it.</summary>
        public required int Room { get; set; }

        public int People { get; set; }

        /// <summary>How its people live, in hundredths: 0 for gatherers alone, 200 for farmers alone.</summary>
        public int Skill { get; set; }
    }

    private readonly WorldState _world;
    private readonly AuthoredFounding _founding;
    private readonly int _columns, _rows, _stride;
    private readonly bool[] _land;
    private readonly Region?[] _ground;
    private readonly List<Country> _countries = new();
    private readonly List<Group> _groups = new();
    private readonly List<Group> _living = new();
    private readonly List<Meeting> _meetings = new();

    /// <summary>What the chronicle will be told when the run is over.</summary>
    private readonly List<HistoryEvent> _told = new();

    private int _year;

    /// <summary>Every group that ever lived, by id.</summary>
    public IReadOnlyList<Group> Groups => _groups;

    public IReadOnlyList<Meeting> Meetings => _meetings;

    internal EarlyCenturies(WorldState world, AuthoredFounding founding, Prehistory before)
    {
        _world = world;
        _founding = founding;
        _stride = world.Terrain.HydrologyStride;

        // The points rivers were derived on. All of them are remembered, so nothing is sampled here.
        TerrainSample[] grid = world.Terrain.SampleGrid(_stride, out _columns, out _rows);
        _land = new bool[grid.Length];
        _ground = new Region?[grid.Length];
        for (int node = 0; node < grid.Length; node++)
        {
            _land[node] = !grid[node].IsSubmerged && BiomeClassifier.IsHabitable(BiomeClassifier.Classify(grid[node]));
            if (_land[node]) _ground[node] = GroundOf(node);
        }

        ReadWishes();
        Settle(before);
    }

    // ---- The first year ----

    private void Settle(Prehistory before)
    {
        long everybody = 0;
        foreach (AncientPlace place in before.Places) everybody += place.People;

        int start = _world.Config.StartYear;
        IRng rng = _world.Root.Fork("early-centuries.start");
        var centres = new List<(int X, int Z)>();
        foreach (AncientPlace place in before.Places)
        {
            int[] nodes = Around(place, before.Cell);
            if (nodes.Length == 0) continue;

            int people = Reckon(place.People, before.Places.Count, everybody);
            int count = Math.Clamp((people + (GroupSize / 2)) / GroupSize, 1, MostGroups);
            int home = _countries.Count;
            int feeds = Math.Max(people * 5 / 4, TooFew * 2);
            _countries.Add(new Country { Nodes = nodes, Feeds = feeds, Room = feeds });
            centres.Add((
                (int)(place.X * _world.Config.Bounds.Width), (int)(place.Z * _world.Config.Bounds.Height)));

            for (int i = 0; i < count; i++)
            {
                int share = (people * (i + 1) / count) - (people * i / count);
                Begin(null, place.Culture, place.Life, share, home, nodes[(i + rng.NextInt(nodes.Length)) % nodes.Length], start, rng);
            }
        }

        // Next to one another: within a cell and a half, both ways.
        long wide = (long)(before.Cell.X * 1.6 * _world.Config.Bounds.Width);
        long tall = (long)(before.Cell.Z * 1.6 * _world.Config.Bounds.Height);
        for (int i = 0; i < _countries.Count; i++)
        {
            var beside = new List<(long Far, int Country)>();
            for (int j = 0; j < _countries.Count; j++)
            {
                if (i == j) continue;
                long x = Across(centres[i].X - centres[j].X), z = Math.Abs(centres[i].Z - centres[j].Z);
                if (x <= wide && z <= tall) beside.Add(((x * x) + (z * z), j));
            }

            beside.Sort();
            _countries[i].Beside = beside.ConvertAll(one => one.Country).ToArray();
        }

        // They have lived here for thousands of years, so some meeting places are old already.
        foreach (Group group in _groups)
        {
            if (rng.NextInt(30) == 0) FoundMeeting(group, start, rng, silent: true);
        }
    }

    /// <summary>The head count shown for a place, against a mean of <see cref="PeopleOfAPlace"/>.</summary>
    internal static int Reckon(int people, int places, long everybody) =>
        (int)Math.Max(FewestPeople, (((long)people * PeopleOfAPlace * places) + (everybody / 2)) / everybody);

    private Group Begin(
        int? parent, int culture, WayOfLife life, int people, int country, int node, int year, IRng rng)
    {
        var group = new Group(_groups.Count, parent, culture, life, year) { People = people, Country = country };
        _groups.Add(group);
        _living.Add(group);
        _countries[country].People += people;
        Raise(group, year);
        Camp(group, node, year, rng);
        return group;
    }

    // ---- A year ----

    /// <summary>Lives through one year. After the realms of the year are founded, before anything else happens in it.</summary>
    internal void Live(int year)
    {
        _year = year;
        IRng rng = _world.Root.Fork("early-centuries.year", year);

        foreach (Group group in _living)
        {
            if (_ground[group.Node] is { } ground && !ground.Owner.IsNone)
            {
                group.Realm = ground.Owner;
                Finish(group, year, EarlyEnd.Joined);
            }
        }

        // The ending is its author's to tell, so it is only marked here.
        if (LastDay.Falls(_world, year))
        {
            foreach (Group group in _living)
            {
                if (!group.Lives) continue;
                if (_own) Blame(group, EarlyCause.Ending);
                Finish(group, year, EarlyEnd.Died);
            }

            EndTribes(year);
            foreach (Tie tie in _ties) tie.ToYear ??= year;

            foreach (Meeting meeting in _meetings) meeting.ToYear ??= year;
            Forget();
            return;
        }

        Forget();
        IRng? own = _own ? _world.Root.Fork("first-peoples.year", year) : null;
        if (own is not null)
        {
            LookAround(year);
            Welcome(year);
        }

        if (_living.Count == 0 && _tribes.TrueForAll(one => one.ToYear is not null) && _meetings.TrueForAll(one => one.ToYear is not null)
            && _ties.TrueForAll(one => one.ToYear is not null)) return;

        if (year > _world.Config.StartYear)
        {
            Weather(year, rng);
            Grow(rng);
            Quarrel(year, rng);
            Part(year, rng);
            Gather(year, rng);
            Wander(year, rng);
            Forget();
            if (own is not null)
            {
                Learn(year, own);
                Withdraw(year, own);
                Band(year, own);
                if (_contact) Deal(year, _world.Root.Fork("first-peoples.contact", year));
                if (_raiding) Raid(year, _world.Root.Fork("first-peoples.raids", year));
                Forget();
            }
        }

        Meet(year, rng);
    }

    /// <summary>Hands over everything that happened, for the chronicle to be completed with. Once, when the run is over.</summary>
    internal List<HistoryEvent> Told()
    {
        var told = new List<HistoryEvent>(_told);
        _told.Clear();
        return told;
    }

    /// <summary>Droughts, winters and sickness, which strike a whole country at once.</summary>
    private void Weather(int year, IRng rng)
    {
        for (int i = 0; i < _countries.Count; i++)
        {
            Country country = _countries[i];
            if (rng.NextInt(190) != 0 || country.People == 0) continue;

            int share = rng.NextInt(6, 30), dead = 0, most = -1, where = -1;
            foreach (Group group in _living)
            {
                if (group.Country != i || !group.Lives) continue;
                int lost = group.People * share * Spared(group) / 10000;
                if (group.People > most) (most, where) = (group.People, group.Node);
                Change(group, -lost);
                dead += lost;
                Strike(group, lost, year);
                if (lost * 6 >= group.People) Stay(group, year);
            }

            if (dead < 34) continue;
            (string cause, MeetingSeason season) = rng.NextInt(4) switch
            {
                0 => ("A drought", MeetingSeason.Summer),
                1 => ("A hard winter", MeetingSeason.Winter),
                2 => ("A flood", MeetingSeason.Spring),
                _ => ("A sickness", MeetingSeason.Autumn),
            };
            Say(EventKind.EarlyHardship, season, where, dead >= 70,
                Chronicle.Data(("cause", cause), ("lost", Text(dead))));
        }
    }

    private void Grow(IRng rng)
    {
        foreach (Group group in _living)
        {
            // Births over deaths in ten-thousandths, less as the country fills and below nothing beyond that.
            Country country = _countries[group.Country];
            int rate = 160 * (country.Room - country.People) / country.Room;
            if (_own) rate = Fare(group, country, rate);
            int chance = group.People * Math.Clamp(rate, -160, 160);
            int change = Math.Abs(chance) / 10000 + (rng.NextInt(10000) < Math.Abs(chance) % 10000 ? 1 : 0);
            // And the luck of a small camp.
            int luck = rng.NextInt(12);
            Change(group, (chance < 0 ? -change : change) + (luck == 0 ? 1 : luck == 1 ? -1 : 0));
        }
    }

    private void Quarrel(int year, IRng rng)
    {
        foreach (Group group in _living)
        {
            if (!group.Lives) continue;
            Country country = _countries[group.Country];
            bool tight = country.People > country.Room;
            if (rng.NextInt(tight ? 700 : 2000) != 0) continue;

            Group? other = null;
            foreach (Group one in _living)
            {
                if (one == group || !one.Lives || Steps(one.Node, group.Node) > 2) continue;
                if (one.Tribe is not null && one.Tribe == group.Tribe) continue;
                if (other is null || (one.Culture != group.Culture && other.Culture == group.Culture)) other = one;
            }

            // Those who feast together settle most things there.
            if (other is null || (MeetTogether(group, other) && rng.NextInt(2) == 0)) continue;

            Group loser = group.People < other.People ? group : other;
            int dead = 1 + rng.NextInt(2 + (loser.People / 12));
            Change(loser, -dead);
            if (_own) Blame(loser, EarlyCause.Quarrel);
            string over = (group.Life, other.Life) switch
            {
                (WayOfLife.Herding, WayOfLife.Herding) => rng.NextInt(2) == 0 ? "pasture" : "stolen animals",
                (WayOfLife.Gathering, _) or (_, WayOfLife.Gathering) => "hunting grounds",
                (WayOfLife.Farming, WayOfLife.Farming) => rng.NextInt(2) == 0 ? "fields" : "water",
                _ => rng.NextInt(2) == 0 ? "water" : "trampled fields",
            };
            Say(EventKind.EarlyQuarrel, MeetingSeason.Summer, group.Node, dead >= 6, Chronicle.Data(
                ("who", Who(group.Life, other.Life)), ("over", over), ("dead", dead == 1 ? "one person" : Text(dead) + " people")));

            int refuge = Refuge(loser.Country, loser.People);
            if (refuge >= 0) Move(loser, refuge, year, rng);
            else Stay(loser, year);
        }
    }

    /// <summary>Groups grown too large part. Some send people away, others halve.</summary>
    private void Part(int year, IRng rng)
    {
        int count = _living.Count;
        for (int i = 0; i < count; i++)
        {
            Group group = _living[i];
            if (!group.Lives || group.People < Crowded || rng.NextInt(8) != 0) continue;

            int leaving = group.People * rng.NextInt(35, 51) / 100;
            int refuge = Refuge(group.Country, leaving);
            int country = refuge >= 0 ? refuge : group.Country;
            if (PickNode(country, group.Node, rng) is not { } node) continue;

            if (rng.NextInt(3) == 0)
            {
                int staying = group.People - leaving, home = group.Country, at = group.Node;
                Finish(group, year, EarlyEnd.Split);
                Begin(group.Id, group.Culture, group.Life, staying, home, at, year, rng);
            }
            else
            {
                Change(group, -leaving);
                Stay(group, year);
            }

            Group gone = Begin(group.Id, group.Culture, group.Life, leaving, country, node, year, rng);
            if (country != group.Country) TellOfMoving(gone, group.Node, "for want of room", rng);
        }
    }

    /// <summary>Those who are too few join a neighbour, or are the last of their country.</summary>
    private void Gather(int year, IRng rng)
    {
        foreach (Group group in _living)
        {
            if (!group.Lives || group.People >= TooFew || (group.People >= Doomed && rng.NextInt(5) != 0)) continue;

            Group? host = null;
            int best = int.MaxValue;
            foreach (Group one in _living)
            {
                if (one == group || !one.Lives || one.People < TooFew) continue;
                int far = Steps(one.Node, group.Node);
                if (far > 2) continue;
                int cost = (far * 4) + (one.Culture == group.Culture ? 0 : 6) + (one.Life == group.Life ? 0 : 3)
                    + (MeetTogether(one, group) ? 0 : 3) + (one.People / 30);
                // Some would sooner be the last of their own than live as others do.
                if (group.Temper == EarlyTemper.Apart && one.Culture != group.Culture) continue;
                if (cost < best) (best, host) = (cost, one);
            }

            // A handful of people do not always reach them.
            if (host is not null && (group.People >= Doomed || rng.NextInt(3) != 0))
            {
                int joining = group.People;
                Finish(group, year, EarlyEnd.Merged);
                if (_own) group.Into = host.Id;
                Change(host, joining);
                Stay(host, year);
            }
            else if (group.People < Doomed)
            {
                Finish(group, year, EarlyEnd.Died);
                bool last = true;
                foreach (Group one in _groups)
                {
                    if (one.Culture == group.Culture && (one.Lives || one.End == EarlyEnd.Joined)) last = false;
                }

                DetMap<string, string> data = Chronicle.Data(("who", Who(group.Life, group.Life)));
                if (last) data["voice"] = "tradition";
                Say(EventKind.EarlyPeopleLost, MeetingSeason.Winter, group.Node, last, data);
            }
        }
    }

    private void Wander(int year, IRng rng)
    {
        foreach (Group group in _living)
        {
            if (!group.Lives || --group.MovesIn > 0) continue;

            int from = group.Node, was = group.Country;
            // Now and then somebody goes to look at the next country and stays there.
            Country here = _countries[was];
            bool far = here.Beside.Length > 0 && rng.NextInt(here.People > here.Room ? 5 : 16) == 0;
            int country = far ? Refuge(was, group.People) : was;
            Move(group, country >= 0 ? country : was, year, rng);
            if (group.Country != was) TellOfMoving(group, from, null, rng);
        }
    }

    private void TellOfMoving(Group group, int from, string? cause, IRng rng)
    {
        // Most of it is ordinary life. A large party, or one in seven of the others, is remembered.
        if (group.People < 80 && rng.NextInt(7) != 0) return;
        if (_ground[from] is not { } left || _ground[group.Node] is not { } found || left == found) return;

        DetMap<string, string> data = Chronicle.Data(
            ("people", Text(group.People)), ("who", Who(group.Life, group.Life)));
        if (cause is not null) data["cause"] = cause;
        Say(EventKind.EarlyMigration, MeetingSeason.Spring, group.Node, false, data, left.Id);
    }

    // ---- Meeting places ----

    private void Meet(int year, IRng rng)
    {
        foreach (Meeting meeting in _meetings)
        {
            if (meeting.ToYear is not null) continue;
            if (_ground[meeting.Node] is { } ground && !ground.Owner.IsNone)
            {
                meeting.ToYear = year;
                continue;
            }

            int here = 0, farmers = 0, gatherers = 0;
            foreach (Group group in _living)
            {
                if (Steps(group.Node, meeting.Node) > MeetingReach) continue;
                here++;
                if (group.Life == WayOfLife.Farming) farmers++;
                if (group.Life == WayOfLife.Gathering) gatherers++;
                if (meeting.Came.Count < 24) meeting.Came.Add(group.Id);
            }

            meeting.Lonely = here < 2 ? meeting.Lonely + 1 : 0;
            int age = year - meeting.FromYear;
            if (meeting.Lonely > 8)
            {
                meeting.ToYear = year;
                Say(EventKind.EarlyMeetingEnded, meeting.Season, meeting.Node, false,
                    Chronicle.Data(("spot", Spot(meeting.Kind)), ("years", Chronicle.Years(Math.Max(1, age)))));
                continue;
            }

            if (meeting.Monument is not null || here < 4 || age < 30 || rng.NextInt(220) != 0) continue;

            meeting.Monument = new EarlyMonument(Works(meeting, farmers * 2 > here, gatherers > 0, rng), year);
            Say(EventKind.EarlyMonumentRaised, meeting.Season, meeting.Node, true, Chronicle.Data(
                ("spot", Spot(meeting.Kind)), ("work", meeting.Monument.Kind switch
                {
                    MonumentKind.StandingStones => "raised a ring of standing stones",
                    MonumentKind.PaintedCave => "painted the walls of a cave",
                    MonumentKind.Mound => "heaped a great mound over their dead",
                    _ => "carved the rocks with animals and signs",
                })));
        }

        if (year == _world.Config.StartYear) return;
        int count = _living.Count;
        for (int i = 0; i < count; i++)
        {
            if (rng.NextInt(1500) == 0) FoundMeeting(_living[i], year, rng, silent: false);
        }
    }

    private MonumentKind Works(Meeting meeting, bool farmers, bool gatherers, IRng rng)
    {
        (int x, int z) = At(meeting.Node);
        bool rock = _world.Terrain.Landform.RuggednessAt(x, z) > 0.6;
        if (rock && rng.NextInt(3) != 0) return gatherers || rng.NextInt(2) == 0 ? MonumentKind.PaintedCave : MonumentKind.CarvedRock;
        return farmers || rng.NextInt(2) == 0
            ? rng.NextInt(2) == 0 ? MonumentKind.StandingStones : MonumentKind.Mound
            : rng.NextInt(2) == 0 ? MonumentKind.StandingStones : MonumentKind.CarvedRock;
    }

    /// <summary>Looks for the best spot near a group that at least three groups of two countries can reach.</summary>
    private void FoundMeeting(Group first, int year, IRng rng, bool silent)
    {
        var coming = new List<Group>();
        bool peoples = false, countries = false;
        foreach (Group group in _living)
        {
            if (Steps(group.Node, first.Node) > MeetingReach - 2) continue;
            coming.Add(group);
            peoples |= group.Culture != first.Culture;
            countries |= group.Country != first.Country;
        }

        if (coming.Count < 3 || !(peoples || countries)) return;

        int row = first.Node / _columns, column = first.Node % _columns, chosen = -1, best = 0;
        MeetingKind kind = MeetingKind.Spring;
        for (int dz = -2; dz <= 2; dz++)
        {
            for (int dx = -2; dx <= 2; dx++)
            {
                if (NodeAt(column + dx, row + dz) is not { } node || !_land[node]) continue;
                if (_ground[node] is not { } ground || !ground.Owner.IsNone || Kept(ground)) continue;

                (MeetingKind here, int worth) = Draw(node, peoples);
                worth += rng.NextInt(20) - (4 * Math.Max(Math.Abs(dx), Math.Abs(dz)));
                if (worth > best) (best, chosen, kind) = (worth, node, here);
            }
        }

        if (chosen < 0) return;
        foreach (Meeting other in _meetings)
        {
            if (other.ToYear is null && Steps(other.Node, chosen) < MeetingsApart) return;
        }

        (decimal x, decimal z) = Near(chosen, rng);
        MeetingSeason season = kind switch
        {
            MeetingKind.Shore => rng.NextInt(2) == 0 ? MeetingSeason.Spring : MeetingSeason.Autumn,
            MeetingKind.Passage => MeetingSeason.Autumn,
            MeetingKind.Border => rng.NextInt(2) == 0 ? MeetingSeason.Winter : MeetingSeason.Autumn,
            _ => MeetingSeason.Summer,
        };
        var meeting = new Meeting(_meetings.Count, kind, season, chosen, x, z, year);
        foreach (Group group in coming)
        {
            if (Steps(group.Node, chosen) <= MeetingReach) meeting.Came.Add(group.Id);
        }

        _meetings.Add(meeting);
        if (silent) return;

        WayOfLife life = first.Life;
        bool mixed = coming.Exists(one => one.Life != life);
        Say(EventKind.EarlyMeetingBegan, season, chosen, false, Chronicle.Data(
            ("who", mixed ? "people" : Who(life, life)),
            ("every", season.ToString().ToLowerInvariant()),
            ("spot", Spot(kind))));
    }

    /// <summary>What a point is worth meeting at, and for what.</summary>
    private (MeetingKind Kind, int Worth) Draw(int node, bool peoples)
    {
        Hydrology water = _world.Terrain.Hydrology;
        (int x, int z) = At(node);
        if (_world.Terrain.Landform.IsPass(x, z)) return (MeetingKind.Passage, 38);
        if (water.IsConfluence(x, z)) return (MeetingKind.Ford, 48);
        if (water.IsRiver(x, z)) return (MeetingKind.Ford, 40);
        if (water.IsCoast(x, z) && water.ShelterAt(x, z) > 0.4) return (MeetingKind.Shore, 42);
        return peoples ? (MeetingKind.Border, 32) : (MeetingKind.Spring, 30);
    }

    private bool MeetTogether(Group one, Group other)
    {
        foreach (Meeting meeting in _meetings)
        {
            if (meeting.ToYear is null && meeting.Came.Contains(one.Id) && meeting.Came.Contains(other.Id)) return true;
        }

        return false;
    }

    // ---- Moving about ----

    /// <summary>The neighbouring country with the most room to spare, or -1 when none has any.</summary>
    private int Refuge(int from, int people)
    {
        int best = -1, room = people / 2;
        foreach (int one in _countries[from].Beside)
        {
            int spare = _countries[one].Room - _countries[one].People;
            if (spare > room && Array.Exists(_countries[one].Nodes, Free)) (best, room) = (one, spare);
        }

        return best;
    }

    private void Move(Group group, int country, int year, IRng rng)
    {
        if (PickNode(country, group.Node, rng) is not { } node)
        {
            group.MovesIn = Rest(group.Life, rng);
            return;
        }

        _countries[group.Country].People -= group.People;
        _countries[country].People += group.People;
        group.Country = country;
        Camp(group, node, year, rng);
    }

    /// <summary>A free point of a country, another than the one left if there is a choice.</summary>
    private int? PickNode(int country, int left, IRng rng)
    {
        int[] nodes = _countries[country].Nodes;
        int start = rng.NextInt(nodes.Length);
        int? found = null;
        for (int i = 0; i < nodes.Length; i++)
        {
            int node = nodes[(start + i) % nodes.Length];
            if (!Free(node)) continue;
            if (node != left) return node;
            found = node;
        }

        return found;
    }

    private bool Free(int node) => _ground[node] is not { } ground || ground.Owner.IsNone;

    private void Camp(Group group, int node, int year, IRng rng)
    {
        group.Node = node;
        group.MovesIn = Rest(group.Life, rng);
        (decimal x, decimal z) = Near(node, rng);
        Keep(group, new EarlyStay(year, x, z, group.People));
    }

    /// <summary>Notes how many live in the same spot now.</summary>
    private static void Stay(Group group, int year)
    {
        if (group.Lives) Keep(group, group.Kept[^1] with { Year = year, People = group.People });
    }

    private static void Keep(Group group, EarlyStay stay)
    {
        // One stay for a year: the last word on it counts.
        if (group.Kept.Count > 0 && group.Kept[^1].Year == stay.Year) group.Kept.RemoveAt(group.Kept.Count - 1);
        group.Kept.Add(stay);
    }

    /// <summary>Years before a group moves on.</summary>
    private static int Rest(WayOfLife life, IRng rng) => life switch
    {
        WayOfLife.Gathering => rng.NextInt(2, 7),
        WayOfLife.Herding => rng.NextInt(8, 22),
        _ => rng.NextInt(45, 110),
    };

    private void Change(Group group, int people)
    {
        people = Math.Max(people, -group.People);
        group.People += people;
        _countries[group.Country].People += people;
    }

    private void Finish(Group group, int year, EarlyEnd end)
    {
        group.ToYear = year;
        group.End = end;
        if (end is EarlyEnd.Merged or EarlyEnd.Died or EarlyEnd.Left) group.Cause = Why(group);
        _countries[group.Country].People -= group.People;
    }

    private void Forget() => _living.RemoveAll(one => !one.Lives);

    // ---- Telling ----

    /// <summary>Whether a country waits for a people whose author tells what happened there.</summary>
    private bool Kept(Region ground) => _founding.Holds(ground);

    private void Say(
        EventKind kind, MeetingSeason season, int node, bool notable, DetMap<string, string> data, EntityId from = default,
        bool taken = false)
    {
        if (_ground[node] is not { } ground || (!taken && !ground.Owner.IsNone) || Kept(ground)) return;
        if (from.Kind == EntityKind.Region && Kept(_world.Regions[from])) return;

        World.Calendar calendar = _world.Config.Calendar;
        _told.Add(new HistoryEvent(_told.Count, _year, kind, ground.Id, from, default, null, data)
        {
            Day = (int)season * calendar.SeasonsPerYear / 4 * calendar.DaysPerSeason,
            Significance = notable ? Significance.Notable : Significance.Routine,
        });
    }

    private static string Text(int count) => count.ToString(CultureInfo.InvariantCulture);

    private static string Who(WayOfLife one, WayOfLife other) =>
        one != other ? "people" : one switch
        {
            WayOfLife.Farming => "farmers",
            WayOfLife.Herding => "herders",
            _ => "gatherers",
        };

    private static string Spot(MeetingKind kind) => kind switch
    {
        MeetingKind.Ford => "at a ford",
        MeetingKind.Shore => "on a sheltered shore",
        MeetingKind.Passage => "at a mountain pass",
        MeetingKind.Border => "where the lands of two peoples touch",
        _ => "at a spring",
    };

    // ---- The ground ----

    private (int X, int Z) At(int node) => (
        _world.Config.Bounds.MinX + (node % _columns * _stride),
        _world.Config.Bounds.MinZ + (node / _columns * _stride));

    private int? NodeAt(int column, int row)
    {
        if (row < 0 || row >= _rows) return null;
        if (_world.Config.EastWestPeriodic) column = ((column % _columns) + _columns) % _columns;
        else if (column < 0 || column >= _columns) return null;
        return (row * _columns) + column;
    }

    private long Across(int distance)
    {
        long far = Math.Abs(distance);
        return _world.Config.EastWestPeriodic ? Math.Min(far, _world.Config.Bounds.Width - far) : far;
    }

    private int Steps(int one, int other)
    {
        int across = Math.Abs((one % _columns) - (other % _columns));
        if (_world.Config.EastWestPeriodic) across = Math.Min(across, _columns - across);
        return Math.Max(across, Math.Abs((one / _columns) - (other / _columns)));
    }

    /// <summary>A spot near a point, in ten-thousandths of the map.</summary>
    private (decimal X, decimal Z) Near(int node, IRng rng)
    {
        TerrainBounds bounds = _world.Config.Bounds;
        int reach = Math.Min(Astray, _stride / 3);
        long Share(long at, long size) => Math.Clamp(at * 10000 / size, 0, 9999);
        long x = (node % _columns * _stride) + rng.NextInt(-reach, reach + 1);
        long z = (node / _columns * _stride) + rng.NextInt(-reach, reach + 1);
        if (_world.Config.EastWestPeriodic) x = (x + bounds.Width) % bounds.Width;
        return (Share(x, bounds.Width) / 10000m, Share(z, bounds.Height) / 10000m);
    }

    /// <summary>The region a point answers to: its own, or a land one beside it when its own is mostly sea.</summary>
    private Region? GroundOf(int node)
    {
        TerrainBounds bounds = _world.Config.Bounds;
        int size = _world.Config.RegionSize;
        int columns = (bounds.Width + size - 1) / size, rows = (bounds.Height + size - 1) / size;
        int column = Math.Min(node % _columns * _stride / size, columns - 1);
        int row = Math.Min(node / _columns * _stride / size, rows - 1);
        Region region = _world.Regions[(row * columns) + column];
        if (region.IsLand) return region;
        foreach (EntityId next in region.AdjacentRegions)
        {
            if (_world.Regions[next].IsLand) return _world.Regions[next];
        }

        return null;
    }

    /// <summary>The points of a place one can live at. Its cell first, then a step around it.</summary>
    private int[] Around(AncientPlace place, AncientCell cell)
    {
        TerrainBounds bounds = _world.Config.Bounds;
        double x = place.X * bounds.Width / _stride, z = place.Z * bounds.Height / _stride;
        double wide = cell.X * bounds.Width / _stride / 2, tall = cell.Z * bounds.Height / _stride / 2;
        for (int more = 0; more < 2; more++)
        {
            var nodes = new List<int>();
            for (int row = (int)Math.Ceiling(z - tall - more); row <= z + tall + more; row++)
            {
                for (int column = (int)Math.Ceiling(x - wide - more); column <= x + wide + more; column++)
                {
                    if (NodeAt(column, row) is { } node && _land[node] && !nodes.Contains(node)) nodes.Add(node);
                }
            }

            if (nodes.Count > 0) return nodes.ToArray();
        }

        return Array.Empty<int>();
    }
}
