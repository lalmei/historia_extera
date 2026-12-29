using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>People of a town that was given up, who came to live with a group or made one of their own.</summary>
public sealed record EarlyGuests(int Year, EntityId Town, int People);

/// <summary>
/// What passes between the groups outside the realms and the towns: refugees, and with
/// <see cref="WorldFeatures.Contact"/> goods, marriages, remedies and people who settle.
/// </summary>
/// <remarks>
/// <para>Taking in refugees reads the history like the rest of the class. <b>Contact writes it</b>: it moves people in and
/// out of towns, feeds them a little better and can bring them a craft. So it is a feature of its own.</para>
///
/// <para>No town that a written people founded or holds has any of it, unless its author allows it with
/// <see cref="WorldFeatures.FreePeoples"/>.</para>
/// </remarks>
public sealed partial class EarlyCenturies
{
    /// <summary>How much of the trade part of a town's limit one person who trades with it is worth.</summary>
    private const double WorthOfATrader = 0.5;

    /// <summary>Refugees who are this many keep to themselves.</summary>
    private const int Enough = 60;

    /// <summary>Years of trade before a group may move into the town.</summary>
    private const int LongTrade = 40;

    /// <summary>A group and the town it trades with.</summary>
    public sealed class Tie
    {
        internal Tie(int group, EntityId town, int year)
        {
            Group = group;
            Town = town;
            FromYear = year;
        }

        public int Group { get; }

        public EntityId Town { get; }

        public int FromYear { get; }

        public int? ToYear { get; internal set; }

        /// <summary>Those of the group who married into the town.</summary>
        public int IntoTown { get; internal set; }

        /// <summary>Those of the town who married into the group.</summary>
        public int IntoGroup { get; internal set; }
    }

    private readonly List<Tie> _ties = new();
    private readonly Dictionary<EntityId, int> _traders = new();
    private bool _contact, _free;
    private int _refugeesSeen;

    /// <summary>By the year they began. Empty without <see cref="WorldFeatures.Contact"/>.</summary>
    public IReadOnlyList<Tie> Ties => _ties;

    /// <summary>Whether groups and towns deal with each other.</summary>
    public bool HaveContact => _contact;

    /// <summary>What those outside the realms add to the trade part of a town's limit.</summary>
    internal double TradeWith(Settlement town) =>
        _contact && _traders.TryGetValue(town.Id, out int people) ? people * WorthOfATrader : 0.0;

    // ---- Those who fled a town ----

    private void Welcome(int year)
    {
        if (_world.Features.Refugees is not { } state) return;
        for (; _refugeesSeen < state.Groups.Count; _refugeesSeen++) Welcome(state.Groups[_refugeesSeen], year);
    }

    private void Welcome(WildGroup coming, int year)
    {
        int column = (coming.X - _world.Config.Bounds.MinX + (_stride / 2)) / _stride;
        int row = (coming.Z - _world.Config.Bounds.MinZ + (_stride / 2)) / _stride;
        if (NodeAt(column, Math.Clamp(row, 0, _rows - 1)) is not { } node) return;

        IRng rng = _world.Root.Fork("first-peoples.refugees", coming.Number);
        Group? host = null;
        foreach (Group one in _living)
        {
            if (!one.Lives || one.Temper == EarlyTemper.Apart || Steps(one.Node, node) > Reach + 1) continue;
            if (host is null || Steps(one.Node, node) < Steps(host.Node, node)) host = one;
        }

        if (host is not null && coming.People < Enough)
        {
            Change(host, coming.People);
            Stay(host, year);
            host.Took.Add(new EarlyGuests(year, coming.TownId, coming.People));
            Say(EventKind.EarlyRefugeesJoined, MeetingSeason.Spring, host.Node, false, Chronicle.Data(
                ("people", Text(coming.People)), ("who", Who(host.Life, host.Life))), coming.TownId);
            return;
        }

        // Camps of their own, in the nearest country that has room to stand in.
        int country = -1, best = Reach + 3;
        for (int i = 0; i < _countries.Count; i++)
        {
            foreach (int one in _countries[i].Nodes)
            {
                if (Free(one) && Steps(one, node) < best) (best, country) = (Steps(one, node), i);
            }
        }

        if (country < 0 || CultureOf(coming.TownId, node) is not { } culture) return;
        int camps = Math.Clamp((coming.People + (Enough / 2)) / Enough, 1, MostGroups);
        for (int i = 0; i < camps; i++)
        {
            int share = (coming.People * (i + 1) / camps) - (coming.People * i / camps);
            if (PickNode(country, -1, rng) is not { } at) return;
            Group camp = Begin(null, culture, WayOfLife.Farming, share, country, at, year, rng);
            camp.Took.Add(new EarlyGuests(year, coming.TownId, share));
            if (i == 0)
            {
                Say(EventKind.EarlyRefugeesSettled, MeetingSeason.Spring, at, coming.People >= 100,
                    Chronicle.Data(("people", Text(coming.People))), coming.TownId);
            }
        }
    }

    /// <summary>The ancient culture that the founders of a town came from, or that of the nearest group.</summary>
    private int? CultureOf(EntityId town, int node)
    {
        EntityId founder = _world.Settlements[town].FoundedBy;
        IReadOnlyList<Descent> lines = _founding.Ancestry!.Descents;
        for (int i = 0; i < lines.Count; i++)
        {
            if (!founder.IsNone && _founding.RealmAt(i) == founder) return lines[i].From.Culture;
        }

        // A realm that broke away later has no line of its own.
        Group? nearest = null;
        foreach (Group one in _living)
        {
            if (nearest is null || Steps(one.Node, node) < Steps(nearest.Node, node)) nearest = one;
        }

        return nearest?.Culture;
    }

    // ---- Goods, marriages and people ----

    private void Deal(int year, IRng rng)
    {
        foreach (Tie tie in _ties)
        {
            if (tie.ToYear is null) Keep(tie, year, rng);
        }

        foreach (Group group in _living)
        {
            if (!group.Lives || group.Tied is not null || group.Near is null || group.Temper == EarlyTemper.Apart) continue;
            if (rng.NextInt(group.Temper == EarlyTemper.Open ? 25 : 70) != 0) continue;
            if (TownNear(group, MayDeal) is not { } town) continue;

            group.Tied = new Tie(group.Id, town.Id, year);
            _ties.Add(group.Tied);
            Say(EventKind.EarlyTradeBegan, MeetingSeason.Summer, group.Node, false, Chronicle.Data(
                ("who", Who(group.Life, group.Life)), ("goods", group.Life switch
                {
                    WayOfLife.Herding => "wool and hides for grain and tools",
                    WayOfLife.Farming => "grain and flax for tools and salt",
                    _ => "furs and honey for tools and salt",
                })), town.Id);
        }

        _traders.Clear();
        foreach (Group group in _living)
        {
            if (group.Lives && group.Tied is { } tie) _traders[tie.Town] = _traders.GetValueOrDefault(tie.Town) + group.People;
        }
    }

    private bool MayDeal(Settlement town) =>
        _free || (!_founding.IsWritten(town.CivilizationId) && !_founding.IsWritten(town.FoundedBy));

    private void Keep(Tie tie, int year, IRng rng)
    {
        Group group = _groups[tie.Group];
        Settlement town = _world.Settlements[tie.Town];
        if (!group.Lives || !town.IsActive || !MayDeal(town) || !InReach(group, town))
        {
            tie.ToYear = year;
            group.Tied = null;
            if (group.Lives && !town.IsActive && year - tie.FromYear >= 20)
            {
                Say(EventKind.EarlyTradeEnded, MeetingSeason.Autumn, group.Node, false, Chronicle.Data(
                    ("who", Who(group.Life, group.Life)), ("years", Chronicle.Years(year - tie.FromYear))), town.Id);
            }

            return;
        }

        if (rng.NextInt(30) == 0) Marry(tie, group, town, rng);

        // What one town knows of herbs reaches another by way of those who live between them.
        if (group.KnowsRemedies && rng.NextInt(60) == 0 && RemediesFrom(group) is { } from && from != town.Id)
        {
            Practices.Bring(_world, town, Craft.Apothecary, year, from);
        }

        if (group.Temper != EarlyTemper.Open || group.Tribe is not null || year - tie.FromYear < LongTrade) return;
        if (rng.NextInt(250) != 0) return;

        Say(EventKind.EarlyPeopleSettled, MeetingSeason.Spring, group.Node, group.People >= 60, Chronicle.Data(
            ("people", Text(group.People)), ("who", Who(group.Life, group.Life)),
            ("years", Chronicle.Years(year - tie.FromYear))), town.Id);
        Add(town, group.People);
        group.Home = town.Id;
        Finish(group, year, EarlyEnd.Settled);
        tie.ToYear = year;
        group.Tied = null;
    }

    /// <summary>The town where a group learned its remedies, or where the group it parted from did.</summary>
    internal EntityId? RemediesFrom(Group group)
    {
        for (Group? one = group; one is not null; one = one.Parent is { } parent ? _groups[parent] : null)
        {
            if (one.Learned.Find(lesson => lesson.Skill == EarlySkill.Remedies) is { } learned) return learned.Town;
        }

        return null;
    }

    private void Marry(Tie tie, Group group, Settlement town, IRng rng)
    {
        int people = rng.NextInt(1, 4);
        // A small group is where they go, and a large one where they come from.
        if (group.People < 30 || (group.People < 60 && rng.NextInt(2) == 0))
        {
            if (town.Population < 200) return;
            Add(town, -people);
            Change(group, people);
            tie.IntoGroup += people;
        }
        else
        {
            Add(town, people);
            Change(group, -people);
            tie.IntoTown += people;
        }

        if (rng.NextInt(3) == 0)
        {
            Say(EventKind.EarlyMarriage, MeetingSeason.Summer, group.Node, false,
                Chronicle.Data(("who", Who(group.Life, group.Life))), town.Id);
        }
    }

    private void Add(Settlement town, int people)
    {
        town.Population += people;
        if (_world.Civilizations.Contains(town.CivilizationId)) _world.Civilizations[town.CivilizationId].Population += people;
    }

    private bool InReach(Group group, Settlement town)
    {
        (int x, int z) = At(group.Node);
        long reach = (long)(Reach + 1) * _stride, dx = Across(town.X - x), dz = town.Z - z;
        return (dx * dx) + (dz * dz) <= reach * reach;
    }
}
