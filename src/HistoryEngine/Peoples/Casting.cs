using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>What the next ruler of a written people has to be.</summary>
internal sealed class Role
{
    /// <summary>How far from the age its author gave a person may be.</summary>
    internal const int AgeSlack = 10;

    /// <summary>Nobody is chosen who would have to be older than this at the end of a planned reign.</summary>
    private const int Oldest = 80;

    /// <summary>Next best to old: somebody who has had the time to learn the office.</summary>
    private const int Grown = 40;

    private readonly Casting _casting;

    public Role(Casting casting, HistoryLock.Ward ward, int year)
    {
        _casting = casting;
        Ward = ward;
        Until = year;
    }

    public HistoryLock.Ward Ward { get; }

    public List<HistoryLock.Entry> Entries { get; } = new();

    public string? Name { get; set; }

    public Sex? Sex { get; set; }

    public int? BirthYear { get; set; }

    /// <summary>The last year they are to reign.</summary>
    public int Until { get; set; }

    /// <summary>Whether the author decided this reign, rather than only who may not have it.</summary>
    public bool Bound { get; set; }

    /// <summary>Somebody the history has already met under this name.</summary>
    public Figure? Person { get; set; }

    public bool Suits(WorldState world, Civilization realm, Culture culture, Figure figure, int year)
    {
        // A child may inherit where the realm's own law lets one. No author means a child by default.
        if (!figure.IsAlive || (Bound && figure.AgeIn(year) < Succession.MajorityAge)) return false;
        if (Succession.HoldsAThrone(world, figure) || realm.RulerIds.Contains(figure.Id)) return false;
        if (culture.Succession == SuccessionLaw.Agnatic && figure.Sex != Entities.Sex.Male) return false;
        if (Bound && (_casting.IsDoomed(figure) || figure.CultureId != culture.Id)) return false;
        if (Sex is { } sex && figure.Sex != sex) return false;
        if (BirthYear is { } born)
        {
            if (Math.Abs(figure.BirthYear - born) > AgeSlack) return false;
        }
        else if (Bound && figure.AgeIn(Until) > Oldest)
        {
            return false;
        }

        return _casting.MayReign(world, realm, figure, year);
    }

    /// <summary>Those who would grow old in a planned reign, if there are any.</summary>
    /// <remarks>
    /// Short reigns one after the other are what an office given late in life looks like. Without
    /// this the young take it, and every one of them has to be got rid of after seven years.
    /// </remarks>
    /// <param name="orAnyone">Whether the young will do when there is nobody else.</param>
    public List<Figure> Elders(List<Figure> line, bool orAnyone)
    {
        if (!Bound || BirthYear.HasValue) return line;

        List<Figure> old = line.FindAll(figure => figure.AgeIn(Until) >= Casting.Old);
        if (old.Count > 0) return old;

        List<Figure> grown = line.FindAll(figure => figure.AgeIn(Until) >= Grown);
        return grown.Count > 0 || !orAnyone ? grown : line;
    }

    /// <summary>A birth year for somebody who has to be invented.</summary>
    public int Born(int year, IRng rng)
    {
        if (BirthYear is { } born) return born;

        int ripe = 75 - (Until - year);
        int least = Math.Min(30, Math.Max(Succession.MajorityAge + 2, ripe));
        return year - rng.NextInt(least, Math.Max(least, Math.Min(56, ripe)) + 1);
    }
}

/// <summary>
/// Finds, among the people the engine invents, the ones an author has named.
/// </summary>
/// <remarks>
/// <para>A named person is somebody of the simulation: a claimant already in line where one fits,
/// somebody grown in the realm where none does, and a newcomer only when there is nobody. They are
/// given the author's name in the year the history first speaks of them. Until the last year it does,
/// nothing the engine invents may kill them, and while the history has them reign nothing may take
/// the throne from them.</para>
///
/// <para>Names are given in the year itself, never ahead: a history could otherwise be read in the
/// years before it, and those have to stay as they were.</para>
///
/// <para>Nobody who came from another people is given a part: an author writes about their own.</para>
/// </remarks>
internal sealed class Casting
{
    /// <summary>The age at which a ruler's death needs no explaining.</summary>
    internal const int Old = 60;

    /// <summary>A house its realm cannot do without never falls below this many of the living.</summary>
    private const int LeastHouse = 3;

    private readonly HistoryLock _held;
    private readonly int _end;

    /// <summary>The last year each person is sure to live.</summary>
    private readonly DetMap<EntityId, int> _spared = new();

    /// <summary>The year each person is to die.</summary>
    private readonly DetMap<EntityId, int> _doomed = new();

    /// <summary>Everyone given a part, named or not.</summary>
    private readonly List<EntityId> _cast = new();

    public Casting(HistoryLock held, int end)
    {
        _held = held;
        _end = end;
    }

    // -----------------------------------------------------------------------
    // Asked by the systems
    // -----------------------------------------------------------------------

    public bool IsCast(Figure figure) => _cast.Contains(figure.Id);

    public bool IsDoomed(Figure figure) => _doomed.ContainsKey(figure.Id);

    public bool Spares(EntityId figure, int year) => _spared.GetOrDefault(figure, int.MinValue) >= year;

    /// <summary>Whether a realm's written rules let this person have the throne.</summary>
    public bool MayReign(WorldState world, Civilization realm, Figure figure, int year)
    {
        if (_held.WardOf(realm.Id) is null) return true;

        // Somebody the author wrote about without a crown never had one.
        if (IsCast(figure)) return false;

        if (figure.IsMarried && _held.Forbids(realm.Id, Prohibition.MarriedRuler, year)) return false;

        if (realm.RulerIds.Count > 0
            && figure.DynastyId != world.Figures[realm.RulerIds[0]].DynastyId
            && _held.Forbids(realm.Id, Prohibition.OtherHouse, year))
        {
            return false;
        }

        if (!_held.Forbids(realm.Id, Prohibition.Inheritance, year)) return true;

        foreach (EntityId id in realm.RulerIds)
        {
            if (id != figure.Id && Succession.AreCloseKin(world, figure, world.Figures[id])) return false;
        }

        return true;
    }

    /// <summary>Whether a throne is one the history has filled for now.</summary>
    public bool Seated(WorldState world, Civilization realm, int year) =>
        _held.WardOf(realm.Id) is not null
        && !realm.CurrentRulerId.IsNone
        && Spares(realm.CurrentRulerId, year);

    /// <summary>What the next ruler has to be, or null when the author said nothing about it.</summary>
    public Role? Next(WorldState world, Civilization realm, int year) =>
        _held.WardOf(realm.Id) is { } ward ? RoleOf(world, ward, realm.Id, year) : null;

    /// <summary>The same, for the founder of a realm that does not exist yet.</summary>
    public Role? Founder(WorldState world, AuthoredPeople people, int year)
    {
        foreach (HistoryLock.Ward ward in _held.Wards)
        {
            if (ward.People.Id == people.Id) return RoleOf(world, ward, EntityId.None, year);
        }

        return null;
    }

    private Role? RoleOf(WorldState world, HistoryLock.Ward ward, EntityId realm, int year)
    {
        var role = new Role(this, ward, year);
        Reign? reign = ward.Reigns.Find(one => one.From <= year && year <= one.Through);
        if (reign is not null)
        {
            role.Until = reign.Through;
            role.Bound = reign.Through > reign.From;
        }

        foreach (HistoryLock.Entry entry in _held.Entries)
        {
            if (entry.Ward != ward || entry.Fact.Kind != FactKind.Ruler || !entry.Cast.IsNone) continue;
            if (entry.From < year || entry.From > role.Until || entry.Failure is not null) continue;

            AuthoredFact fact = entry.Fact;
            if (role.Name is not null && fact.Name is not null && role.Name != fact.Name)
            {
                entry.Failure = $"'{role.Name}' was still reigning";
                continue;
            }

            role.Bound = true;
            role.Entries.Add(entry);
            role.Name ??= fact.Name;
            role.Sex ??= fact.Sex;
            if (fact.Age is { } age) role.BirthYear ??= entry.From - age;
        }

        if (role.Name is not null)
        {
            role.Person = Known(world, ward, role.Name);

            // A name the author uses again further on is one life, and one reign.
            if (reign is null) role.Until = Math.Max(role.Until, LastOf(ward, role.Name, rulerOnly: true));
        }

        if (role.Bound) return role;

        return realm.IsNone
            || !(ward.Named.Count > 0
                || _held.Forbids(realm, Prohibition.Inheritance, year)
                || _held.Forbids(realm, Prohibition.OtherHouse, year)
                || _held.Forbids(realm, Prohibition.MarriedRuler, year))
            ? null
            : role;
    }

    // -----------------------------------------------------------------------
    // The year
    // -----------------------------------------------------------------------

    /// <summary>Puts everyone in place before the author's sentences about them are written.</summary>
    public void Open(WorldState world, int year)
    {
        Bury(world, year);

        foreach (HistoryLock.Ward ward in _held.Wards)
        {
            if (ward.Realm.IsNone || !world.Civilizations[ward.Realm].IsActive) continue;

            Civilization realm = world.Civilizations[ward.Realm];
            KeepHouse(world, realm, year);
            if (!ward.Vacant) Throne(world, ward, realm, year);

            foreach (HistoryLock.Entry entry in _held.Entries)
            {
                if (entry.Ward == ward && entry.From == year && entry.Fact.Kind == FactKind.Figure
                    && entry.Fact.Name is not null)
                {
                    Place(world, ward, realm, entry, year);
                }
            }
        }
    }

    /// <summary>Ends the lives dated this year. Run again once the year's facts are told.</summary>
    public void Bury(WorldState world, int year)
    {
        // Whoever is dated to die on the last day does so in it, with everybody else.
        if (LastDay.Falls(world, year)) return;

        foreach (EntityId id in _doomed.Keys.ToList())
        {
            if (_doomed[id] != year) continue;

            _doomed.Remove(id);
            _spared.Remove(id);
            Figure figure = world.Figures[id];
            if (!figure.IsAlive) continue;

            foreach (HistoryLock.Ward ward in _held.Wards)
            {
                // Nobody is crowned in the few weeks left. The author's history ends on this death.
                if (!ward.Realm.IsNone && world.Civilizations[ward.Realm].CurrentRulerId == id)
                {
                    ward.Vacant = year == _end;
                }
            }

            Kill(world, figure, year);
        }
    }

    private void Throne(WorldState world, HistoryLock.Ward ward, Civilization realm, int year)
    {
        bool founding = realm.RulerSinceYear == year && realm.RulerIds.Count == 1;
        if (founding) return;

        bool change = ward.Reigns.Exists(reign => reign.From == year);
        Role? role = RoleOf(world, ward, ward.Realm, year);
        bool asked = role is { Entries.Count: > 0 };
        if (!change && !asked) return;

        Culture culture = world.CultureOf(realm);
        if (world.Figures.Contains(realm.CurrentRulerId))
        {
            Figure ruler = world.Figures[realm.CurrentRulerId];
            if (!change && Fits(role!, culture, ruler))
            {
                Take(world, role!, ruler, year);
                return;
            }

            End(world, ward, realm, culture, ruler, year);
        }

        SuccessionSystem.Crown(
            world, realm, culture, year, world.Root.Fork("history:" + ward.People.Id + "/throne", year));
    }

    /// <summary>Whether whoever is on the throne can turn out to be the person the author means.</summary>
    private bool Fits(Role role, Culture culture, Figure ruler)
    {
        if (role.Person is { } known) return known.Id == ruler.Id;
        if (ruler.CultureId != culture.Id) return false;
        if (IsCast(ruler) && role.Name is not null) return false;
        if (role.Sex is { } sex && ruler.Sex != sex) return false;
        return role.BirthYear is not { } born || Math.Abs(ruler.BirthYear - born) <= Role.AgeSlack;
    }

    /// <summary>Makes a person the one the author wrote about.</summary>
    public void Take(WorldState world, Role role, Figure figure, int year)
    {
        if (role.Name is not null) Call(world, role.Ward, figure, role.Name);

        int until = role.Bound ? Math.Min(role.Until, _end) : int.MinValue;
        foreach (HistoryLock.Entry entry in role.Entries)
        {
            entry.Cast = figure.Id;
            entry.Done = true;
            until = Math.Max(until, Promise(role.Ward, entry, figure));
        }

        if (role.Bound) Spare(figure, until);
        if (role.Entries.Count > 0 && !IsCast(figure)) _cast.Add(figure.Id);
    }

    /// <summary>How long a fact needs its person alive. Takes note of a death it dates.</summary>
    private int Promise(HistoryLock.Ward ward, HistoryLock.Entry entry, Figure figure)
    {
        int until = entry.To;
        if (entry.Fact.Name is { } name) until = Math.Max(until, LastOf(ward, name, rulerOnly: false));
        // Whoever the author sends into the last day has to be there for it.
        if (entry.Fact.Fate.HasValue) until = Math.Max(until, _end);
        if (entry.Fact.Dies is not { } dies) return until;

        int death = HistoryLock.YearOf(_end, dies);
        _doomed[figure.Id] = death;
        if (death == _end && _held.WorldEnds) return death;

        return Math.Max(until, death - 1);
    }

    private void Spare(Figure figure, int until)
    {
        if (!Spares(figure.Id, until)) _spared[figure.Id] = until;
    }

    private int LastOf(HistoryLock.Ward ward, string name, bool rulerOnly)
    {
        int last = int.MinValue;
        foreach (HistoryLock.Entry entry in _held.Entries)
        {
            if (entry.Ward != ward || entry.Fact.Name != name) continue;
            if (entry.Fact.Kind == FactKind.Ruler || (!rulerOnly && entry.Fact.Kind == FactKind.Figure))
            {
                last = Math.Max(last, entry.To);
            }
        }

        return last;
    }

    private static Figure? Known(WorldState world, HistoryLock.Ward ward, string name) =>
        ward.Named.TryGetValue(name, out EntityId id) ? world.Figures[id] : null;

    private static void Call(WorldState world, HistoryLock.Ward ward, Figure figure, string name)
    {
        ward.Named[name] = figure.Id;
        if (figure.Name == name) return;

        string was = figure.FullName;
        figure.Name = name;
        figure.RegnalNumber = 0;
        Houses.Restyle(world, figure, was);
    }

    // -----------------------------------------------------------------------
    // Ends of reigns
    // -----------------------------------------------------------------------

    private void End(
        WorldState world, HistoryLock.Ward ward, Civilization realm, Culture culture, Figure ruler, int year)
    {
        bool lives = Spares(ruler.Id, year) || IsDoomed(ruler);
        if (!lives && !(ward.History.Renounce && ruler.AgeIn(year) < Old))
        {
            Kill(world, ruler, year);
            return;
        }

        string title = ruler.OpenOffice(OfficeKind.Ruler)?.Title ?? culture.RulerTitle;
        ruler.EndOffice(OfficeKind.Ruler, year);
        Occupations.Sync(world, ruler, year);
        Conspiracies.EndAtLossOfThrone(world, ruler, year);
        realm.CurrentRulerId = EntityId.None;
        realm.RegentId = EntityId.None;

        world.Chronicle.Record(
            year,
            EventKind.RulerAbdicated,
            ruler.Id,
            obj: realm.Id,
            location: realm.CapitalId,
            data: Chronicle.Data(("title", title)));
    }

    internal static void Kill(WorldState world, Figure figure, int year)
    {
        bool old = figure.AgeIn(year) >= Old;
        Houses.Die(
            world, figure, year,
            old ? DeathCause.OldAge : DeathCause.Illness,
            old ? null : Ailments.For(world, figure, year));
    }

    // -----------------------------------------------------------------------
    // People who do not reign
    // -----------------------------------------------------------------------

    private void Place(
        WorldState world, HistoryLock.Ward ward, Civilization realm, HistoryLock.Entry entry, int year)
    {
        AuthoredFact fact = entry.Fact;
        IRng rng = HistoryLock.Stream(world, entry, year);
        Culture culture = world.CultureOf(realm);

        Figure? person = Known(world, ward, fact.Name!);
        if (person is null)
        {
            bool Suits(Figure figure) =>
                figure.IsAlive && figure.CivilizationId == realm.Id && figure.CultureId == culture.Id
                && !Succession.HoldsAThrone(world, figure) && !IsCast(figure) && !IsDoomed(figure)
                && !Spares(figure.Id, year) && !realm.RulerIds.Contains(figure.Id)
                && (fact.Sex is not { } sex || figure.Sex == sex)
                && (fact.Age is { } age
                    ? Math.Abs(figure.AgeIn(year) - age) <= Role.AgeSlack
                    : figure.AgeIn(year) is >= 20 and <= 60);

            var governing = new List<Figure>();
            var free = new List<Figure>();
            foreach (Figure figure in world.Figures)
            {
                if (!Suits(figure)) continue;
                if (figure.Holds(OfficeKind.Governor)) governing.Add(figure);
                else if (figure.CurrentOffice is null) free.Add(figure);
            }

            List<Figure> pool = fact.Office == OfficeKind.Governor && governing.Count > 0 ? governing : free;
            person = pool.Count > 0
                ? rng.Pick(pool)
                : Houses.NewFigure(
                    world, realm, culture,
                    fact.Sex ?? (rng.Chance(0.5) ? Sex.Male : Sex.Female),
                    year - (fact.Age ?? rng.NextInt(25, 46)));
            Call(world, ward, person, fact.Name!);
            _cast.Add(person.Id);
        }

        entry.Cast = person.Id;
        Spare(person, Promise(ward, entry, person));

        if (fact.Office == OfficeKind.Governor && !person.Holds(OfficeKind.Governor)
            && !Post(world, realm, culture, person, year))
        {
            entry.Failure = "there was no town to govern";
            return;
        }

        entry.Done = true;
    }

    /// <summary>Gives somebody a town to govern: one without a governor first, else the largest.</summary>
    private static bool Post(
        WorldState world, Civilization realm, Culture culture, Figure person, int year)
    {
        Settlement? town = null;
        bool vacant = false;
        foreach (Settlement candidate in world.ActiveSettlementsOf(realm))
        {
            if (candidate.IsCapital || candidate.IsOccupied) continue;

            bool open = Offices.GovernorOf(world, candidate) is null;
            if (town is not null && (vacant && !open || vacant == open && candidate.Population <= town.Population))
            {
                continue;
            }

            town = candidate;
            vacant = open;
        }

        if (town is null) return false;

        if (Offices.GovernorOf(world, town) is { } sitting)
        {
            Offices.Lapse(world, sitting, OfficeKind.Governor, year);
        }

        Offices.Grant(
            world, realm, culture, person, OfficeKind.Governor, town.Id, EntityId.None,
            "by the town's own council", year);
        return true;
    }

    /// <summary>Has a sitting ruler name an heir because the author says so.</summary>
    public void Adopt(WorldState world, Civilization realm, HistoryLock.Entry entry, int year)
    {
        if (!world.Figures.Contains(realm.CurrentRulerId))
        {
            entry.Failure = "there was no ruler to adopt anyone";
            return;
        }

        Figure ruler = world.Figures[realm.CurrentRulerId];
        Culture culture = world.CultureOf(realm);
        List<Figure> worthy = Adoption.Worthiest(world, realm, culture, ruler)
            .FindAll(figure => figure.Id != realm.HeirId && figure.CultureId == culture.Id
                && !IsCast(figure) && MayReign(world, realm, figure, year));

        IRng rng = HistoryLock.Stream(world, entry, year);
        Figure heir = worthy.Count > 0
            ? worthy[0]
            : Houses.NewFigure(
                world, realm, culture, rng.Chance(0.5) ? Sex.Male : Sex.Female, year - rng.NextInt(18, 31));
        Adoption.Adopt(world, realm, ruler, heir, year);

        // Whoever was adopted by name of the author lives to be crowned, where the reign has an end.
        Reign? reign = entry.Ward.Reigns.Find(one => one.From <= year && year <= one.Through);
        Spare(heir, Math.Min(_end, (reign?.Through ?? year - 1) + 1));
        entry.Cast = heir.Id;
        entry.Done = true;
    }

    /// <summary>Brings a cousin into the record before a house its realm depends on runs out.</summary>
    private void KeepHouse(WorldState world, Civilization realm, int year)
    {
        if (!_held.Forbids(realm.Id, Prohibition.OtherHouse, year)) return;
        if (Succession.HouseOf(world, realm) is not { IsExtinct: false } house) return;

        int living = 0;
        foreach (EntityId id in house.MemberIds)
        {
            if (world.Figures[id].IsAlive && world.Figures[id].CivilizationId == realm.Id) living++;
        }

        IRng rng = world.Root.Fork("history:house", house.Id.ToDiscriminator()).Fork("year", year);
        for (; living < LeastHouse; living++)
        {
            Sex sex = rng.Chance(0.5) ? Sex.Male : Sex.Female;
            Enrol(world, realm, Houses.NewFigure(
                world, realm, world.CultureOf(realm), sex, year - rng.NextInt(Succession.MajorityAge, 31)));
        }
    }

    /// <summary>A ruler for a throne nobody living may have.</summary>
    public Figure Invent(
        WorldState world, Civilization realm, Culture culture, Role role, int year, IRng rng)
    {
        bool ofTheHouse = _held.Forbids(realm.Id, Prohibition.OtherHouse, year);
        bool ofNoHouse = _held.Forbids(realm.Id, Prohibition.Inheritance, year);
        if (!ofTheHouse && !ofNoHouse)
        {
            return Houses.FoundDynasty(world, realm, culture, year, rng, role);
        }

        Sex sex = role.Sex
            ?? (culture.Succession == SuccessionLaw.Agnatic || rng.Chance(0.5) ? Sex.Male : Sex.Female);
        Figure person = Houses.NewFigure(world, realm, culture, sex, role.Born(year, rng));
        person.Occupation = Occupation.Court;
        if (ofTheHouse) Enrol(world, realm, person);
        return person;
    }

    private static void Enrol(WorldState world, Civilization realm, Figure person)
    {
        if (Succession.HouseOf(world, realm) is not { IsExtinct: false } house) return;

        person.DynastyId = house.Id;
        person.Occupation = Occupation.Court;
        house.MemberIds.Add(person.Id);
    }
}
