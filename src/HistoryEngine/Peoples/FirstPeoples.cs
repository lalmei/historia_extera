using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Naming;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>What brought a group to its end, when no realm took its country.</summary>
public enum EarlyCause
{
    /// <summary>The land left to it no longer fed it.</summary>
    Hunger,

    /// <summary>A drought, a winter, a flood or a sickness.</summary>
    HardYear,

    Quarrel,

    /// <summary>Nobody within reach to marry or to trade with.</summary>
    Alone,

    /// <summary>A realm drew near.</summary>
    Realm,

    /// <summary>The last day an author wrote.</summary>
    Ending,
}

public enum EarlySkill
{
    Herds,
    Crops,
    Remedies,
}

/// <summary>How a group stands to the ways of others.</summary>
public enum EarlyTemper
{
    Open,
    Cautious,

    /// <summary>It knows how others live, and does not want to.</summary>
    Apart,
}

/// <summary>Something a group learned, or lost again.</summary>
/// <param name="Group">The group it learned from.</param>
/// <param name="Town">The town it learned from.</param>
public sealed record EarlyLesson(int Year, EarlySkill Skill, bool Lost, int? Group, EntityId? Town);

public enum TribeEnd
{
    /// <summary>Realms took the country of its last groups.</summary>
    Joined,

    /// <summary>Its groups went their own ways again, or a single one was left.</summary>
    Parted,

    Died,

    /// <summary>They went where nobody follows them.</summary>
    Left,
}

/// <param name="ToYear">Null for the one who leads at the end of the run.</param>
public sealed record EarlyChief(string Name, int FromYear, int? ToYear);

/// <param name="ToYear">The first year it was no longer part of the tribe.</param>
public sealed record EarlyMember(int Group, int FromYear, int? ToYear);

/// <summary>
/// What becomes of the groups that no realm takes in, with <see cref="WorldFeatures.FirstPeoples"/>: they learn or
/// fall behind, leave, and join together as tribes.
/// </summary>
/// <remarks>
/// <para>It keeps the rule of the class: the history is read and never written. Every draw of its own comes from
/// streams of its own, so the early centuries without it stay what they were.</para>
///
/// <para>No tribe is made of the culture a written people comes from, unless its author allows it with
/// <see cref="WorldFeatures.FreePeoples"/>.</para>
/// </remarks>
public sealed partial class EarlyCenturies
{
    /// <summary>Grid steps from which a realm is felt, and others can be married, taught or joined.</summary>
    private const int Reach = 3;

    private const int FewestGroups = 3;
    private const int FewestTogether = 100;
    private const int MostTogether = 8;

    /// <summary>Years without a realm in sight after which a tribe has no more reason to be one.</summary>
    private const int Forgotten = 40;

    private const int CropGround = 35;

    public sealed class Tribe
    {
        internal Tribe(int id, string name, int culture, EntityId realm, int year)
        {
            Id = id;
            Name = name;
            Culture = culture;
            Realm = realm;
            FromYear = year;
            Seen = year;
        }

        public int Id { get; }

        public string Name { get; }

        /// <summary>That of its first chief.</summary>
        public int Culture { get; }

        /// <summary>The realm its groups drew together against.</summary>
        public EntityId Realm { get; }

        public int FromYear { get; }

        public int? ToYear { get; internal set; }

        public TribeEnd? End { get; internal set; }

        /// <summary>Oldest first.</summary>
        public IReadOnlyList<EarlyChief> Chiefs => Led;

        /// <summary>By the year they joined.</summary>
        public IReadOnlyList<EarlyMember> Members => Came;

        internal List<EarlyChief> Led { get; } = new();

        internal List<EarlyMember> Came { get; } = new();

        /// <summary>The groups in it now.</summary>
        internal List<Group> Groups { get; } = new();

        internal int LeadsUntil { get; set; }

        /// <summary>The last year that what it took, or is paid, feeds it.</summary>
        internal int FedUntil { get; set; }

        /// <summary>The last year a realm was near.</summary>
        internal int Seen { get; set; }

        /// <summary>A point of its country, for what is told when nobody is left there.</summary>
        internal int Node { get; set; }
    }

    private readonly List<Tribe> _tribes = new();
    private readonly SortedSet<int> _written = new();
    private readonly Dictionary<int, NamingLanguage> _tongues = new();
    private bool _own;

    /// <summary>Every tribe there ever was, by id. Empty without <see cref="WorldFeatures.FirstPeoples"/>.</summary>
    public IReadOnlyList<Tribe> Tribes => _tribes;

    /// <summary>Whether these groups have a history of their own, beyond moving about.</summary>
    public bool HaveTheirOwnHistory => _own;

    private void ReadWishes()
    {
        _own = _world.Config.Features.HasFlag(WorldFeatures.FirstPeoples);
        _contact = _own && _world.Config.Features.HasFlag(WorldFeatures.Contact);
        _raiding = _own && _world.Config.Features.HasFlag(WorldFeatures.Raids);
        _free = _world.Config.Features.HasFlag(WorldFeatures.FreePeoples);
        if (!_own || _free) return;
        foreach (Descent one in _founding.Ancestry!.Descents)
        {
            if (one.People is not null) _written.Add(one.From.Culture);
        }
    }

    /// <summary>What a new group is like: its parent's child, or somebody nobody knows yet.</summary>
    private void Raise(Group group, int year)
    {
        if (!_own) return;
        if (group.Parent is { } id)
        {
            Group parent = _groups[id];
            group.Temper = parent.Temper;
            group.Born = parent.Born;
            group.KnowsRemedies = parent.KnowsRemedies;
            group.Near = parent.Near;
            group.Away = parent.Away;
            if (parent.Tribe is { } tribe) Enter(tribe, group, year);
            return;
        }

        group.Temper = _world.Root.Fork("first-peoples.temper", group.Id).NextInt(20) switch
        {
            < 9 => EarlyTemper.Open,
            < 15 => EarlyTemper.Cautious,
            _ => EarlyTemper.Apart,
        };
    }

    // ---- What surrounds them ----

    /// <summary>Counts what the realms have left to each country, and looks who is near whom.</summary>
    private void LookAround(int year)
    {
        var better = new int[_countries.Count];
        var skill = new int[_countries.Count];
        var trade = new int[_countries.Count];
        foreach (Group group in _living)
        {
            better[group.Country] += ((int)group.Life - (int)group.Born) * group.People;
            skill[group.Country] += (int)group.Life * group.People;
            if (group.Tied is not null) trade[group.Country] += group.People;
        }

        for (int i = 0; i < _countries.Count; i++)
        {
            Country country = _countries[i];
            if (country.People == 0) continue;
            int free = 0;
            foreach (int node in country.Nodes)
            {
                if (Free(node)) free++;
            }

            country.Skill = 100 * skill[i] / country.People;

            // Herds feed a fifth more than gathering, and fields a fifth more than herds. Trade with a town adds a tenth.
            int worth = 100 + (20 * better[i] / country.People) + (10 * trade[i] / country.People);
            country.Room = Math.Max(1, (int)((long)country.Feeds * free * worth / (100L * country.Nodes.Length)));
        }

        foreach (Group group in _living)
        {
            // Every fifth year for each, which is as often as anything here changes.
            if ((year + group.Id) % 5 != 0 && year - group.FromYear > 1) continue;
            Watch(group);
            group.Alone = group.Tied is not null || _living.Exists(one => one != group && Steps(one.Node, group.Node) <= Reach) ? null : group.Alone ?? year;
        }
    }

    /// <summary>The realm nearest to a group, if one is within reach.</summary>
    private void Watch(Group group)
    {
        int row = group.Node / _columns, column = group.Node % _columns;
        group.Near = null;
        group.Away = int.MaxValue;
        for (int dz = -Reach; dz <= Reach; dz++)
        {
            for (int dx = -Reach; dx <= Reach; dx++)
            {
                int away = Math.Max(Math.Abs(dx), Math.Abs(dz));
                if (away >= group.Away || NodeAt(column + dx, row + dz) is not { } node) continue;
                if (_ground[node] is not { } ground || ground.Owner.IsNone) continue;
                group.Near = ground.Owner;
                group.Away = away;
            }
        }
    }

    /// <summary>
    /// The growth of a group in ten-thousandths, once its neighbours are counted. Those who know less than the others of
    /// their country lose ground to them, and those with nobody to marry within reach dwindle, faster in each generation.
    /// </summary>
    private int Fare(Group group, Country country, int rate)
    {
        rate += (((int)group.Life * 100) - country.Skill) * 60 / 100;
        if (_raiding && group.Tribe is { } fed && fed.FedUntil >= _year) rate += 60;
        if (group.Alone is { } since) rate -= Math.Min(260, 60 + (2 * (_year - since)));
        if (rate < -80 && country.People > country.Room) Blame(group, EarlyCause.Hunger);
        return rate;
    }

    // ---- Learning, and falling behind ----

    private void Learn(int year, IRng rng)
    {
        foreach (Group group in _living)
        {
            if (rng.NextInt(100) != 0) continue;
            int willing = group.Temper switch { EarlyTemper.Open => 55, EarlyTemper.Cautious => 25, _ => 2 };
            if (_countries[group.Country].People > _countries[group.Country].Room) willing += willing / 2;
            if (group.Tied is not null) willing *= 2;
            if (rng.NextInt(100) >= willing) continue;

            Settlement? town = TownNear(group);
            if (town is not null && !group.KnowsRemedies && town.Holds(Craft.Apothecary) && rng.NextInt(2) == 0)
            {
                group.KnowsRemedies = true;
                Teach(group, year, new EarlyLesson(year, EarlySkill.Remedies, false, null, town.Id), group.Life, rng);
                continue;
            }

            bool fertile = _ground[group.Node] is { } ground && ground.Fertility * 100 >= CropGround;
            Group? teacher = null;
            foreach (Group one in _living)
            {
                if (one.Life <= group.Life || (one.Life == WayOfLife.Farming && !fertile) || Steps(one.Node, group.Node) > Reach) continue;
                // Those they feast with first, then the nearest way of life to their own.
                if (teacher is null || Nearer(one, teacher, group)) teacher = one;
            }

            WayOfLife was = group.Life;
            if (teacher is not null)
            {
                group.Life = teacher.Life;
                Teach(group, year, new EarlyLesson(
                    year, teacher.Life == WayOfLife.Farming ? EarlySkill.Crops : EarlySkill.Herds, false, teacher.Id, null), was, rng);
            }
            else if (town is not null && fertile && was != WayOfLife.Farming)
            {
                group.Life = WayOfLife.Farming;
                Teach(group, year, new EarlyLesson(year, EarlySkill.Crops, false, null, town.Id), was, rng);
            }
        }
    }

    private bool Nearer(Group one, Group other, Group to)
    {
        bool knows = MeetTogether(one, to);
        return knows != MeetTogether(other, to) ? knows : one.Life < other.Life;
    }

    private void Teach(Group group, int year, EarlyLesson lesson, WayOfLife was, IRng rng)
    {
        group.Learned.Add(lesson);
        group.MovesIn = Math.Max(1, Math.Min(group.MovesIn, Rest(group.Life, rng)));
        // What came from a town is remembered. Of the rest, one in three.
        if (lesson.Town is null && rng.NextInt(3) != 0) return;
        Say(EventKind.EarlyWayLearned, MeetingSeason.Spring, group.Node, false,
            Chronicle.Data(("who", Who(was, was)), ("what", lesson.Skill switch
            {
                EarlySkill.Herds => "to keep herds",
                EarlySkill.Crops => "to sow fields",
                _ => "which herbs heal",
            })), lesson.Town ?? default);
    }

    /// <summary>The nearest standing town within reach of a group.</summary>
    private Settlement? TownNear(Group group, Func<Settlement, bool>? may = null)
    {
        if (group.Near is null) return null;
        (int x, int z) = At(group.Node);
        long reach = (long)(Reach + 1) * _stride, best = (reach * reach) + 1;
        Settlement? found = null;
        foreach (Settlement town in _world.Settlements)
        {
            if (!town.IsActive || may?.Invoke(town) == false) continue;
            long dx = Across(town.X - x), dz = town.Z - z, far = (dx * dx) + (dz * dz);
            if (far < best) (best, found) = (far, town);
        }

        return found;
    }

    /// <summary>What a hard year leaves behind: a blow, and sometimes a craft nobody is left to teach.</summary>
    private void Strike(Group group, int lost, int year)
    {
        if (!_own || lost == 0) return;
        Blame(group, EarlyCause.HardYear);
        if (group.Life != WayOfLife.Farming || group.Alone is null || lost * 7 < group.People) return;
        if (_world.Root.Fork("first-peoples.loss", ((long)year << 32) | (uint)group.Id).NextInt(3) != 0) return;

        group.Life = WayOfLife.Gathering;
        group.Learned.Add(new EarlyLesson(year, EarlySkill.Crops, true, null, null));
        Say(EventKind.EarlyWayLost, MeetingSeason.Autumn, group.Node, false, new DetMap<string, string>());
    }

    /// <summary>How much of a loss reaches a group, in hundredths. Remedies, a tribe and a town each spare it a part.</summary>
    private int Spared(Group group) =>
        !_own ? 100 : (group.KnowsRemedies ? 75 : 100) * (group.Tribe is null ? 100 : 75) / 100 * (group.Tied is null ? 100 : 85) / 100;

    private void Blame(Group group, EarlyCause cause) => (group.Blow, group.BlowYear) = (cause, _year);

    /// <summary>Why a group is so few: the last blow it took, or how it lived.</summary>
    private EarlyCause? Why(Group group) =>
        !_own ? null
        : group.Blow is { } blow && _year - group.BlowYear <= 15 ? blow
        : group.Alone is not null ? EarlyCause.Alone
        : EarlyCause.Hunger;

    // ---- Out of reach ----

    /// <summary>
    /// Those a realm presses move away, or go for good when no country is left to them. Those who want nothing of others may
    /// go for good as soon as a realm is beside them.
    /// </summary>
    private void Withdraw(int year, IRng rng)
    {
        foreach (Group group in _living)
        {
            if (!group.Lives || group.Near is not { } realm) continue;
            Country country = _countries[group.Country];
            bool pressed = country.Room * 3 < country.Feeds * 2 && country.People > country.Room;
            bool shy = group.Temper == EarlyTemper.Apart && group.Away <= 1;
            if (!pressed && !shy) continue;

            // A tribe holds together and leaves sooner.
            if (rng.NextInt(group.Tribe is null ? 12 : 6) == 0 && Refuge(group.Country, group.People) is var refuge and >= 0)
            {
                int from = group.Node;
                Move(group, refuge, year, rng);
                Watch(group);
                TellOfMoving(group, from, "to stay out of reach", rng);
            }
            else if (shy ? rng.NextInt(80) == 0 : rng.NextInt(150) == 0 && Refuge(group.Country, 0) < 0)
            {
                Blame(group, EarlyCause.Realm);
                Say(EventKind.EarlyPeopleLeft, MeetingSeason.Spring, group.Node, group.People >= 60, Chronicle.Data(
                    ("people", Text(group.People)), ("who", Who(group.Life, group.Life))), realm);
                Finish(group, year, EarlyEnd.Left);
            }
        }
    }

    // ---- Tribes ----

    private void Band(int year, IRng rng)
    {
        foreach (Tribe tribe in _tribes)
        {
            if (tribe.ToYear is null) Lead(tribe, year, rng);
        }

        int count = _living.Count;
        for (int i = 0; i < count; i++)
        {
            Group group = _living[i];
            if (!MayBand(group) || rng.NextInt(60) != 0) continue;
            if (Neighbours(group) is { } tribe) Enter(tribe, group, year);
            else Found(group, year, rng);
        }
    }

    private bool MayBand(Group group) =>
        group.Lives && group.Tribe is null && group.Near is not null && !_written.Contains(group.Culture)
        && _ground[group.Node] is { } ground && !Kept(ground);

    /// <summary>A tribe that a group could live in: against the same realm, and beside one of its own.</summary>
    private Tribe? Neighbours(Group group)
    {
        foreach (Tribe tribe in _tribes)
        {
            if (tribe.ToYear is not null || tribe.Realm != group.Near || tribe.Groups.Count >= MostTogether) continue;
            if (tribe.Groups.Exists(one => one.Lives && Steps(one.Node, group.Node) <= 2 && Get(one, group))) return tribe;
        }

        return null;
    }

    /// <summary>Whether two groups get on: they are kin, or feast together.</summary>
    private bool Get(Group one, Group other) => one.Culture == other.Culture || MeetTogether(one, other);

    private void Found(Group first, int year, IRng rng)
    {
        var together = new List<Group> { first };
        int people = first.People;
        foreach (Group one in _living)
        {
            if (one == first || together.Count == MostTogether || !MayBand(one) || one.Near != first.Near) continue;
            if (Steps(one.Node, first.Node) > Reach + 1 || !Get(one, first)) continue;
            together.Add(one);
            people += one.People;
        }

        if (together.Count < FewestGroups || people < FewestTogether) return;

        Group most = first;
        foreach (Group one in together)
        {
            if (one.People > most.People) most = one;
        }

        EntityId realm = first.Near!.Value;
        var tribe = new Tribe(_tribes.Count, NameFor(most.Culture), most.Culture, realm, year) { Node = most.Node };
        _tribes.Add(tribe);
        foreach (Group one in together) Enter(tribe, one, year);
        Choose(tribe, year, rng);

        WayOfLife life = most.Life;
        Say(EventKind.EarlyTribeFormed, MeetingSeason.Summer, most.Node, true, Chronicle.Data(
            ("tribe", tribe.Name), ("chief", tribe.Led[^1].Name), ("groups", Text(together.Count)),
            ("people", Text(people)), ("who", together.Exists(one => one.Life != life) ? "people" : Who(life, life))), realm);
    }

    private static void Enter(Tribe tribe, Group group, int year)
    {
        group.Tribe = tribe;
        tribe.Groups.Add(group);
        tribe.Came.Add(new EarlyMember(group.Id, year, null));
    }

    private static void Leave(Tribe tribe, Group group, int year)
    {
        group.Tribe = null;
        tribe.Groups.Remove(group);
        int at = tribe.Came.FindLastIndex(one => one.Group == group.Id);
        tribe.Came[at] = tribe.Came[at] with { ToYear = year };
    }

    private void Choose(Tribe tribe, int year, IRng rng)
    {
        if (tribe.Led.Count > 0) tribe.Led[^1] = tribe.Led[^1] with { ToYear = year };
        tribe.Led.Add(new EarlyChief(Tongue(tribe.Culture).Person(rng), year, null));
        tribe.LeadsUntil = year + rng.NextInt(6, 34);
    }

    /// <summary>A year of a tribe: who is still in it, who leads it, and whether it still has a reason to be.</summary>
    private void Lead(Tribe tribe, int year, IRng rng)
    {
        int joined = 0, left = 0;
        EntityId taker = tribe.Realm;
        for (int i = tribe.Groups.Count - 1; i >= 0; i--)
        {
            Group one = tribe.Groups[i];
            if (one.Lives)
            {
                if (one.Near is not null) tribe.Seen = year;
                continue;
            }

            if (one.End == EarlyEnd.Joined)
            {
                (joined, taker) = (joined + 1, one.Realm!.Value);
                Wrong(tribe, taker, year);
            }

            if (one.End == EarlyEnd.Left) left++;
            Leave(tribe, one, year);
        }

        if (tribe.Groups.Count > 0) tribe.Node = tribe.Groups[0].Node;
        if (tribe.Groups.Count < 2)
        {
            // While one of its groups lives on, nobody was the last of it.
            Disband(tribe, year, tribe.Groups.Count > 0 ? TribeEnd.Parted : joined > 0 ? TribeEnd.Joined
                : left > 0 ? TribeEnd.Left : TribeEnd.Died, taker);
            return;
        }

        if (year - tribe.Seen > Forgotten)
        {
            Disband(tribe, year, TribeEnd.Parted, default);
            return;
        }

        if (year < tribe.LeadsUntil) return;
        Choose(tribe, year, rng);

        // Not everybody follows a new chief.
        if (rng.NextInt(4) != 0) return;
        for (int i = tribe.Groups.Count - 1; i >= 0; i--)
        {
            Group one = tribe.Groups[i];
            if (rng.NextInt(one.Culture == tribe.Culture ? 3 : 2) == 0) Leave(tribe, one, year);
        }

        if (tribe.Groups.Count < 2) Disband(tribe, year, TribeEnd.Parted, default);
    }

    private void Disband(Tribe tribe, int year, TribeEnd end, EntityId taker, bool tell = true)
    {
        for (int i = tribe.Groups.Count - 1; i >= 0; i--) Leave(tribe, tribe.Groups[i], year);
        tribe.ToYear = year;
        tribe.End = end;
        tribe.Led[^1] = tribe.Led[^1] with { ToYear = year };
        if (!tell) return;

        DetMap<string, string> data = Chronicle.Data(
            ("tribe", tribe.Name), ("years", Chronicle.Years(Math.Max(1, year - tribe.FromYear))));
        if (end != TribeEnd.Parted) data[Narration.VoiceDataKey] = end.ToString().ToLowerInvariant();
        Say(EventKind.EarlyTribeEnded, MeetingSeason.Autumn, tribe.Node, true, data,
            end == TribeEnd.Joined ? taker : default, taken: true);
    }

    /// <summary>The last day an author wrote, which ends the tribes with everybody else and is not told here.</summary>
    private void EndTribes(int year)
    {
        foreach (Tribe tribe in _tribes)
        {
            if (tribe.ToYear is null) Disband(tribe, year, TribeEnd.Died, default, tell: false);
        }
    }

    // ---- Names ----

    private NamingLanguage Tongue(int culture)
    {
        if (!_tongues.TryGetValue(culture, out NamingLanguage? tongue))
        {
            ulong seed = Hash.Combine(_world.Config.Seed, Hash.OfString("first-peoples.tongue"));
            _tongues[culture] = tongue = NamingLanguage.Derive(Hash.Combine(seed, (ulong)culture));
        }

        return tongue;
    }

    /// <summary>A name that no realm, written people or other tribe has.</summary>
    private string NameFor(int culture)
    {
        IRng rng = _world.Root.Fork("first-peoples.name", _tribes.Count);
        string name = Tongue(culture).People(rng);
        for (int more = 0; more < 30 && Taken(name); more++) name = Tongue(culture).People(rng);
        return name;
    }

    private bool Taken(string name)
    {
        if (_tribes.Exists(one => one.Name == name)) return true;
        foreach (Civilization realm in _world.Civilizations)
        {
            if (realm.Name == name) return true;
        }

        foreach (AuthoredPeople people in _founding.Pack.Peoples)
        {
            if (people.Name == name) return true;
        }

        return false;
    }
}
