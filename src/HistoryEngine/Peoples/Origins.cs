using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>
/// Sorts a finished world into what its author wrote, what they asked for, and the rest.
/// </summary>
/// <remarks>
/// Read back from the chronicle once the run is over rather than noted as it goes: events are put in
/// order at the end of each step and only then have the id they keep. An event is the author's when it
/// is the thing a fact states, in its year and about its people. What merely follows from it (the
/// battles of a written war, the children of a written king) is the engine's.
/// </remarks>
internal static class Origins
{
    /// <summary>Everything a world owes to a pack, or null when it had none.</summary>
    public static ExportAuthored? Of(WorldState world)
    {
        if (world.Peoples is not { } founding) return null;

        PeoplePack pack = founding.Pack;
        HistoryLock? held = world.History;
        IReadOnlyList<Finding> findings = HistoryCheck.Of(world);

        var peoples = new List<ExportAuthoredPeople>();
        var canon = new DetMap<EntityId, bool>();
        foreach (AuthoredPeople people in pack.Peoples)
        {
            EntityId realm = founding.RealmOf(people.Id);
            HistoryLock.Ward? ward = held?.WardOf(realm);
            Name(world, people, realm, canon);

            var facts = new List<ExportFact>();
            foreach (HistoryLock.Entry entry in held?.Entries ?? Array.Empty<HistoryLock.Entry>())
            {
                if (ward is null || entry.Ward != ward) continue;

                EntityId? about = About(world, held!, entry);
                if (about is { } id && entry.Fact.Kind != FactKind.Adoption && Names(entry)) canon[id] = true;
                facts.Add(Told(world, people, entry, about, findings));
            }

            peoples.Add(new ExportAuthoredPeople(
                people.Id,
                people.Name,
                realm,
                realm.IsNone ? EntityId.None : world.Civilizations[realm].CultureId,
                people.Provisional,
                Eras(world, people),
                facts));
        }

        List<ExportInstruction> schedule = Schedule(world, pack, held, out List<EntityId> scheduled);
        scheduled.RemoveAll(canon.ContainsKey);

        var canonEvents = new List<int>();
        var scheduledEvents = new List<int>();
        foreach (HistoryEvent one in world.Chronicle.Events)
        {
            if (IsCanon(world, held, one, canon)) canonEvents.Add(one.Id);
            else if (held is not null && IsScheduled(held, one)) scheduledEvents.Add(one.Id);
        }

        var ids = new List<EntityId>();
        foreach (KeyValuePair<EntityId, bool> pair in canon) ids.Add(pair.Key);
        return new ExportAuthored(pack.Name, peoples, schedule, ids, canonEvents, scheduled, scheduledEvents, Ancient(founding),
            pack.Ending is { } ending ? new ExportEnding(ending.Name, ending.Text, world.EndYear) : null,
            pack.Trades?.Names());
    }

    private static ExportOrigins? Ancient(AuthoredFounding founding)
    {
        if (founding.Ancestry is not { } ancestry) return null;

        Prehistory before = ancestry.Before;
        var descents = new List<ExportDescent>();
        var kin = new List<ExportKinship>();
        for (int i = 0; i < ancestry.Descents.Count; i++)
        {
            Descent one = ancestry.Descents[i];
            var line = new List<int>();
            foreach (AncientCulture culture in before.Line(one.From.Culture)) line.Add(culture.Id);
            descents.Add(new ExportDescent(
                one.People, founding.RealmAt(i), one.Came, one.From.Life, one.From.Since, line));

            for (int j = 0; j < i; j++)
            {
                kin.Add(new ExportKinship(j, i, before.Parted(ancestry.Descents[j].From.Culture, one.From.Culture)));
            }
        }

        return new ExportOrigins(
            before.Eras, before.Cell.X, before.Cell.Z, before.Cultures, before.Places, before.Hearths,
            descents, kin, ancestry.Joined, Groups(founding.Early), Meetings(founding.Early), Tribes(founding.Early),
            founding.Early is { HaveContact: true } early ? early.Ties : null,
            founding.Early is { HaveRaids: true } raided ? raided.Raided : null,
            founding.Early is { HaveRaids: true } answered ? answered.Answers : null);
    }

    private static List<ExportEarlyGroup>? Groups(EarlyCenturies? early)
    {
        if (early is null) return null;

        var groups = new List<ExportEarlyGroup>(early.Groups.Count);
        foreach (EarlyCenturies.Group one in early.Groups)
        {
            groups.Add(new ExportEarlyGroup(
                one.Id, one.Parent, one.Culture, one.LifeAtFirst, one.FromYear, one.ToYear, one.End, one.Realm, one.Stays,
                one.Into, one.Cause, early.HaveTheirOwnHistory ? one.Temper : null, one.Lessons.Count > 0 ? one.Lessons : null,
                one.Guests.Count > 0 ? one.Guests : null, one.Home));
        }

        return groups;
    }

    private static List<ExportTribe>? Tribes(EarlyCenturies? early)
    {
        if (early is not { HaveTheirOwnHistory: true }) return null;

        var tribes = new List<ExportTribe>(early.Tribes.Count);
        foreach (EarlyCenturies.Tribe one in early.Tribes)
        {
            tribes.Add(new ExportTribe(
                one.Id, one.Name, one.Culture, one.Realm, one.FromYear, one.ToYear, one.End, one.Chiefs, one.Members));
        }

        return tribes;
    }

    private static List<ExportEarlyMeeting>? Meetings(EarlyCenturies? early)
    {
        if (early is null) return null;

        var meetings = new List<ExportEarlyMeeting>(early.Meetings.Count);
        foreach (EarlyCenturies.Meeting one in early.Meetings)
        {
            meetings.Add(new ExportEarlyMeeting(
                one.Id, one.Kind, one.X, one.Z, one.FromYear, one.ToYear, one.Season,
                new List<int>(one.Groups), one.Monument));
        }

        return meetings;
    }

    /// <summary>What a people brings with it: itself, its first town, house and faith, if they were named.</summary>
    private static void Name(WorldState world, AuthoredPeople people, EntityId id, DetMap<EntityId, bool> canon)
    {
        if (id.IsNone) return;

        Civilization realm = world.Civilizations[id];
        canon[id] = true;
        canon[realm.CultureId] = true;

        foreach (Settlement town in world.Settlements)
        {
            if (town.FoundedBy == id && town.Name == people.Capital) canon[town.Id] = true;
        }

        if (people.Houses.Count > 0 && realm.RulerIds.Count > 0
            && world.Figures[realm.RulerIds[0]].DynastyId is { IsNone: false } house
            && world.Dynasties[house].Name == people.Houses[0])
        {
            canon[house] = true;
        }

        foreach (Religion religion in world.Religions)
        {
            if (people.Faith?.Name is { } faith && religion.Name == faith) canon[religion.Id] = true;
        }

        foreach (HolySite site in world.HolySites)
        {
            if (site.Description.ByAuthor && canon.ContainsKey(site.ReligionId)) canon[site.Id] = true;
        }
    }

    /// <summary>
    /// Whether a fact makes its subject the author's. Somebody picked to have reigned at a date, without
    /// a name of their own, is still a stranger the engine made up.
    /// </summary>
    private static bool Names(HistoryLock.Entry entry) =>
        entry.Fact.Kind == FactKind.War || !string.IsNullOrWhiteSpace(entry.Fact.Name);

    private static EntityId? About(WorldState world, HistoryLock held, HistoryLock.Entry entry)
    {
        if (!entry.Cast.IsNone) return entry.Cast;

        switch (entry.Fact.Kind)
        {
            case FactKind.TownFounded or FactKind.TownLost or FactKind.Prosperity or FactKind.Famine
                or FactKind.Exodus:
                foreach (Settlement town in world.Settlements)
                {
                    if (town.FoundedBy == entry.Ward.Realm && town.Name == entry.Fact.Name) return town.Id;
                }

                return null;
            case FactKind.War or FactKind.Peace:
                foreach (War war in world.Wars)
                {
                    bool meant = entry.Fact.Kind == FactKind.War
                        ? war.StartYear == entry.From
                        : war.EndYear == entry.From;
                    if (meant && held.IsBetween(war, entry)) return war.Id;
                }

                return null;
            default:
                return null;
        }
    }

    private static ExportFact Told(
        WorldState world, AuthoredPeople people, HistoryLock.Entry entry, EntityId? about,
        IReadOnlyList<Finding> findings)
    {
        AuthoredFact fact = entry.Fact;
        var verdict = Verdict.Shown;
        foreach (Finding finding in findings)
        {
            if (finding.People == people.Id && finding.Id == fact.Id) verdict = finding.Verdict;
        }

        return new ExportFact(
            fact.Id, fact.Kind!.Value,
            fact.First is { } first ? HistoryLock.YearOf(world.EndYear, first) : null,
            fact.Last is { } last ? HistoryLock.YearOf(world.EndYear, last) : null,
            fact.Name, fact.Text, fact.What, fact.With, verdict, about, fact.Adopted is not null);
    }

    private static List<ExportEra> Eras(WorldState world, AuthoredPeople people)
    {
        var eras = new List<ExportEra>();
        foreach (AuthoredEra era in people.History?.Eras ?? Array.Empty<AuthoredEra>())
        {
            eras.Add(new ExportEra(
                era.Id, era.Title,
                HistoryLock.YearOf(world.EndYear, era.From!.Value),
                HistoryLock.YearOf(world.EndYear, era.To!.Value),
                era.Invent));
        }

        return eras;
    }

    private static List<ExportInstruction> Schedule(
        WorldState world, PeoplePack pack, HistoryLock? held, out List<EntityId> wars)
    {
        wars = new List<EntityId>();
        var schedule = new List<ExportInstruction>();
        if (held is null) return schedule;

        IReadOnlyList<Scheduled> report = held.Schedule(world);
        for (int i = 0; i < report.Count; i++)
        {
            AuthoredInstruction asked = pack.Schedule[i];
            Scheduled came = report[i];
            if (came.War is { } war && !wars.Contains(war)) wars.Add(war);
            schedule.Add(new ExportInstruction(
                asked.Id, came.Do, asked.People, asked.With,
                HistoryLock.YearOf(world.EndYear, asked.First),
                HistoryLock.YearOf(world.EndYear, asked.Last),
                asked.Level, asked.Text, came.Done, came.What, came.War,
                asked.Over, asked.Values, asked.Note, asked.Adopted is not null));
        }

        return schedule;
    }

    private static bool IsCanon(
        WorldState world, HistoryLock? held, HistoryEvent one, DetMap<EntityId, bool> canon)
    {
        switch (one.Kind)
        {
            case EventKind.HistoryWritten: return one.DataValue("fact") is not null;
            case EventKind.WorldEnded: return true;
            case EventKind.ReligionFounded or EventKind.HolySiteFounded: return canon.ContainsKey(one.Subject);
            case EventKind.CivilizationFounded: return canon.ContainsKey(one.Subject);
            case EventKind.SettlementFounded: return canon.ContainsKey(one.Subject);
            case EventKind.WarDeclared: return canon.ContainsKey(one.Location);
        }

        foreach (HistoryLock.Entry entry in held?.Entries ?? Array.Empty<HistoryLock.Entry>())
        {
            if (States(world, held!, entry, one)) return true;
        }

        return false;
    }

    /// <summary>Whether an event is the very thing a fact says.</summary>
    private static bool States(WorldState world, HistoryLock held, HistoryLock.Entry entry, HistoryEvent one)
    {
        AuthoredFact fact = entry.Fact;
        if (one.Kind == EventKind.FigureDied)
        {
            return one.Subject == entry.Cast && fact.Dies is { } dies
                && one.Year == HistoryLock.YearOf(world.EndYear, dies);
        }

        if (one.Year != entry.From || !entry.Done) return false;

        return one.Kind switch
        {
            EventKind.RulerCrowned => fact.Kind == FactKind.Ruler && fact.From.HasValue && one.Subject == entry.Cast,
            EventKind.HeirAdopted => fact.Kind == FactKind.Adoption && one.Object == entry.Cast,
            EventKind.SettlementAbandoned => fact.Kind == FactKind.TownLost
                && one.Subject == About(world, held, entry),
            EventKind.SettlementFamine => fact.Kind == FactKind.Famine && one.Object == entry.Ward.Realm
                && (fact.Name is null || world.NameOf(one.Subject) == fact.Name),
            EventKind.PlagueBegan => fact.Kind == FactKind.Plague && one.Object == entry.Ward.Realm,
            EventKind.WarEnded => fact.Kind == FactKind.Peace && held.IsBetween(world.Wars[one.Subject], entry),
            _ => false,
        };
    }

    private static bool IsScheduled(HistoryLock held, HistoryEvent one) =>
        one.Kind == EventKind.HistoryWritten
            ? one.DataValue("scheduled") is not null
            : held.WasAsked(one.Kind, one.Kind == EventKind.WarDeclared ? one.Location : one.Subject, one.Year);
}
