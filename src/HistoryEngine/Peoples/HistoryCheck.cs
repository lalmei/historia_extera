using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

public enum Verdict
{
    /// <summary>It happened in the simulation, or what it forbids did not.</summary>
    Kept = 0,

    /// <summary>Told in the chronicle, in the author's words, with no effect.</summary>
    Shown = 1,

    /// <summary>Dated before the run begins.</summary>
    OutsideTheRun = 3,

    /// <summary>The world says otherwise. One of these and the world is no good to its author.</summary>
    Contradicted = 4,
}

/// <summary>What became of one thing an author wrote.</summary>
/// <param name="Id">The fact's id, <c>era:…</c>, or <c>place:…</c> for a protected town.</param>
public sealed record Finding(string People, string Id, Verdict Verdict, string? Why = null);

/// <summary>
/// Compares a finished world with the histories it was given.
/// </summary>
/// <remarks>
/// Reads the chronicle and the final state rather than the lock's own account of itself: a check
/// that trusted the code it checks would only ever find the mistakes that code already knew about.
/// </remarks>
public static class HistoryCheck
{
    public static IReadOnlyList<Finding> Of(WorldState world)
    {
        var findings = new List<Finding>();
        if (world.History is not { } held) return findings;

        foreach (HistoryLock.Ward ward in held.Wards) Places(world, ward, findings);
        foreach (HistoryLock.Entry entry in held.Entries) findings.Add(Judge(world, held, entry));
        foreach (HistoryLock.Ward ward in held.Wards) Eras(world, held, ward, findings);
        return findings;
    }

    private static void Places(WorldState world, HistoryLock.Ward ward, List<Finding> findings)
    {
        string who = ward.People.Id;
        if (ward.Realm.IsNone)
        {
            findings.Add(new Finding(who, "people", Verdict.Contradicted, "it never appeared"));
            return;
        }

        Civilization realm = world.Civilizations[ward.Realm];
        findings.Add(realm.IsActive
            ? new Finding(who, "people", Verdict.Kept)
            : new Finding(who, "people", Verdict.Contradicted, $"it fell in {realm.EndedYear}"));

        foreach (EntityId id in ward.Kept)
        {
            Settlement place = world.Settlements[id];
            string? why = !place.IsActive && !place.EndedWithWorld ? $"abandoned in {place.AbandonedYear}"
                : place.CivilizationId != ward.Realm ? "held by another realm"
                : id == ward.Seat && realm.CapitalId != id ? "no longer the capital"
                : null;
            findings.Add(new Finding(
                who, "place:" + place.Name, why is null ? Verdict.Kept : Verdict.Contradicted, why));
        }
    }

    private static Finding Judge(WorldState world, HistoryLock held, HistoryLock.Entry entry)
    {
        AuthoredFact fact = entry.Fact;
        string who = entry.Ward.People.Id;

        Finding As(Verdict verdict, string? why = null) => new(who, fact.Id, verdict, why);

        if (entry.To < world.StartYear) return As(Verdict.OutsideTheRun);

        if (fact.Kind == FactKind.Never)
        {
            string? broken = Broken(world, held.IsFact, entry.Ward.Realm, fact.What, entry.From, entry.To)
                ?? (fact.What.Contains(Prohibition.Contact) ? Met(world, held, entry) : null);
            return broken is null ? As(Verdict.Kept) : As(Verdict.Contradicted, broken);
        }

        // Written to begin before the run: nothing told it, and nothing could.
        if (entry.From < world.StartYear && !fact.Acts) return As(Verdict.OutsideTheRun);

        if (fact.Kind is FactKind.Ruler or FactKind.Figure)
        {
            // Told of a time before the realm, or of nobody in particular: there is no one to be.
            Civilization? realm = entry.Ward.Realm.IsNone ? null : world.Civilizations[entry.Ward.Realm];
            if (fact.Kind == FactKind.Figure
                && (fact.Name is null || (realm is not null && entry.From < realm.FoundedYear)))
            {
                return As(Verdict.Shown);
            }

            string? wrong = realm is null ? "the people had no realm"
                : entry.Failure
                    ?? (fact.Kind == FactKind.Ruler ? Reigned(world, realm, entry) : Lived(world, entry));
            return wrong is null ? As(Verdict.Kept) : As(Verdict.Contradicted, wrong);
        }

        if (!fact.Acts) return As(Verdict.Shown);

        if (entry.Failure is { } failure) return As(Verdict.Contradicted, failure);
        return entry.Done ? As(Verdict.Kept) : As(Verdict.Contradicted, "it did not happen");
    }

    /// <summary>What is wrong with a written ruler, read from the reigns as they were.</summary>
    private static string? Reigned(WorldState world, Civilization realm, HistoryLock.Entry entry)
    {
        AuthoredFact fact = entry.Fact;
        var order = new List<EntityId>();
        foreach (EntityId id in realm.RulerIds)
        {
            if (!order.Contains(id)) order.Add(id);
        }

        string wrong = "nobody reigned then";
        for (int i = 0; i < order.Count; i++)
        {
            Figure ruler = world.Figures[order[i]];
            bool sat = ruler.Offices.Exists(held => held.Kind == OfficeKind.Ruler
                && held.CivilizationId == realm.Id
                && held.FromYear <= entry.From && (held.ToYear is not { } left || left >= entry.To));
            if (!sat) continue;

            string? mismatch = fact.Name is not null && ruler.Name != fact.Name ? $"{ruler.FullName} reigned then"
                : fact.Rank is { } rank && rank != i + 1 ? $"they were ruler number {i + 1}"
                : Differs(world, entry, ruler);
            if (mismatch is null) return null;
            wrong = mismatch;
        }

        return wrong;
    }

    private static string? Lived(WorldState world, HistoryLock.Entry entry)
    {
        AuthoredFact fact = entry.Fact;
        string wrong = "nobody of that name lived then";
        bool crowned = false;
        foreach (AuthoredFact other in entry.Ward.History.Facts)
        {
            if (other.Kind == FactKind.Ruler && other.Name == fact.Name) crowned = true;
        }

        foreach (Figure figure in world.Figures)
        {
            if (figure.Name != fact.Name) continue;

            string? mismatch = !crowned && figure.Offices.Exists(held => held.Kind == OfficeKind.Ruler)
                    ? "they reigned, which nothing written says"
                : figure.BirthYear > entry.From || figure.DeathYear < entry.To ? "they were not alive"
                : fact.Office is { } office && !figure.Offices.Exists(held => held.Kind == office
                    && held.FromYear <= entry.From && (held.ToYear is not { } left || left >= entry.From))
                    ? $"they were not {office}"
                : Differs(world, entry, figure);
            if (mismatch is null) return null;
            wrong = mismatch;
        }

        return wrong;
    }

    private static string? Differs(WorldState world, HistoryLock.Entry entry, Figure figure)
    {
        AuthoredFact fact = entry.Fact;
        if (figure.CultureId != world.Civilizations[entry.Ward.Realm].CultureId)
        {
            return $"{figure.FullName} came from another people";
        }

        if (fact.Sex is { } sex && figure.Sex != sex) return $"{figure.FullName} was {figure.Sex}";
        if (fact.Age is { } age && Math.Abs(figure.AgeIn(entry.From) - age) > Role.AgeSlack)
        {
            return $"they were {figure.AgeIn(entry.From)}";
        }

        if (fact.Dies is { } dies && figure.DeathYear != HistoryLock.YearOf(world.EndYear, dies))
        {
            return figure.DeathYear is { } died ? $"they died in {died}" : "they outlived their date";
        }

        return null;
    }

    /// <summary>The first ruler the author's rules about the throne should have kept from it.</summary>
    private static string? BreaksTheLine(
        WorldState world, EntityId id, IReadOnlyList<Prohibition> what, int from, int to)
    {
        Civilization realm = world.Civilizations[id];
        var before = new List<Figure>();
        foreach (EntityId one in realm.RulerIds)
        {
            Figure ruler = world.Figures[one];
            foreach (OfficeHolding held in ruler.Offices)
            {
                if (held.Kind != OfficeKind.Ruler || held.CivilizationId != id) continue;

                bool crowned = held.FromYear >= from && held.FromYear <= to;
                if (crowned && what.Contains(Prohibition.OtherHouse) && before.Count > 0
                    && ruler.DynastyId != before[0].DynastyId)
                {
                    return $"{ruler.FullName}, of another house, crowned in {held.FromYear}";
                }

                if (crowned && what.Contains(Prohibition.Inheritance))
                {
                    foreach (Figure past in before)
                    {
                        if (past.Id != ruler.Id && Succession.AreCloseKin(world, past, ruler))
                        {
                            return $"{ruler.FullName}, kin of {past.FullName}, crowned in {held.FromYear}";
                        }
                    }
                }

                if (what.Contains(Prohibition.MarriedRuler)
                    && WedDuring(world, ruler, Math.Max(from, held.FromYear), Math.Min(to, Reigned(world, held))))
                {
                    return $"{ruler.FullName} was married while reigning from {held.FromYear}";
                }
            }

            if (!before.Contains(ruler)) before.Add(ruler);
        }

        return null;
    }

    /// <summary>The last full year of a reign. In the year they step down, a ruler is free to wed.</summary>
    private static int Reigned(WorldState world, OfficeHolding held) =>
        held.ToYear is { } left ? left - 1 : world.EndYear;

    private static bool WedDuring(WorldState world, Figure ruler, int from, int to)
    {
        if (from > to) return false;

        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind != EventKind.FigureMarried || entry.Year > to) continue;
            if (entry.Subject != ruler.Id && entry.Object != ruler.Id) continue;

            Figure other = world.Figures[entry.Subject == ruler.Id ? entry.Object : entry.Subject];

            // Widowed in the year of a coronation is widowed before it: the engine asks that day.
            if (other.DeathYear is not { } died || died > from) return true;
        }

        return false;
    }

    private static void Eras(
        WorldState world, HistoryLock held, HistoryLock.Ward ward, List<Finding> findings)
    {
        foreach (AuthoredEra era in ward.History.Eras)
        {
            if (era.Invent != Invention.Minor) continue;

            // The year it ends belongs to the next era, unless there is none.
            int from = HistoryLock.YearOf(world.EndYear, era.From!.Value);
            int to = era.To >= -1 ? world.EndYear : HistoryLock.YearOf(world.EndYear, era.To!.Value) - 1;
            string? broken = Broken(world, held.IsWritten, ward.Realm, new[] { Prohibition.War }, from, to);
            findings.Add(new Finding(
                ward.People.Id, "era:" + era.Id, broken is null ? Verdict.Kept : Verdict.Contradicted, broken));
        }
    }

    /// <summary>The first thing in the chronicle that a prohibition ruled out, in plain words.</summary>
    private static string? Broken(
        WorldState world, Func<War, bool> known, EntityId realm, IReadOnlyList<Prohibition> what, int from, int to)
    {
        if (realm.IsNone) return null;
        if (BreaksTheLine(world, realm, what, from, to) is { } line) return line;

        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Year < from || entry.Year > to) continue;

            foreach (Prohibition one in what)
            {
                if (Breaks(world, known, realm, one, entry)) return $"{entry.Kind} in {entry.Year}";
            }
        }

        return null;
    }

    /// <summary>The first dealing between two realms a fact says had none.</summary>
    private static string? Met(WorldState world, HistoryLock held, HistoryLock.Entry entry)
    {
        EntityId realm = entry.Ward.Realm;
        EntityId stranger = entry.Fact.With is { } with ? held.RealmOf(with) : EntityId.None;
        if (realm.IsNone || (entry.Fact.With is not null && stranger.IsNone)) return null;

        foreach (HistoryEvent one in world.Chronicle.Events)
        {
            if (one.Year < entry.From || one.Year > entry.To) continue;

            (EntityId a, EntityId b) = one.Kind switch
            {
                EventKind.WarDeclared or EventKind.AllianceFormed => (one.Subject, one.Object),
                EventKind.TradeRouteOpened => (Holder(world, one.Object), Holder(world, one.Location)),
                _ => (EntityId.None, EntityId.None),
            };

            if (a.IsNone || b.IsNone || a == b || (a != realm && b != realm)) continue;
            if (stranger.IsNone || (a == realm ? b : a) == stranger) return $"{one.Kind} in {one.Year}";
        }

        return null;
    }

    /// <summary>Who has always held a town, or none when it ever changed hands.</summary>
    /// <remarks>
    /// The chronicle does not say whose a town was in a given year. Rather than guess, and refuse a
    /// good world over it, the roads of a town with two pasts are left out of the judgement.
    /// </remarks>
    private static EntityId Holder(WorldState world, EntityId town)
    {
        Settlement place = world.Settlements[town];
        if (place.FoundedBy != place.CivilizationId) return EntityId.None;

        foreach (HistoryEvent one in world.Chronicle.Events)
        {
            if (one.Kind == EventKind.RegionCeded && one.Subject == place.RegionId) return EntityId.None;
        }

        return place.CivilizationId;
    }

    /// <summary>Whether what was found in an event had been lost by a people.</summary>
    private static bool CameBackTo(WorldState world, HistoryEvent entry, EntityId realm)
    {
        Artifact work = world.Artifacts[entry.Subject];
        if (work.TomeContents is { } contents)
        {
            foreach (TomeCopy copy in contents.Copies)
            {
                if (!copy.Recovered || copy.Year != entry.Year) continue;
                return world.Settlements[copy.SourceSettlementId].FoundedBy == realm;
            }
        }

        return LostThings.WasOf(world, work, realm, entry.Year);
    }

    private static bool Breaks(
        WorldState world, Func<War, bool> known, EntityId realm, Prohibition what, HistoryEvent entry) => what switch
    {
        // The war itself is the event's location. One the author wrote is no surprise to them, unless
        // it is only asked for, and a fact rules it out.
        Prohibition.War =>
            (entry.Kind == EventKind.WarDeclared && (entry.Subject == realm || entry.Object == realm)
                && !known(world.Wars[entry.Location]))
            || (entry.Kind == EventKind.WarJoined && entry.Subject == realm),
        Prohibition.DeclareWar => entry.Kind == EventKind.WarDeclared && entry.Subject == realm
            && !known(world.Wars[entry.Location]),
        Prohibition.Revolt => entry.Kind == EventKind.RevoltBroke && entry.Object == realm,
        Prohibition.Secession => entry.Object == realm
            && (entry.Kind == EventKind.RevoltSeceded
                || (entry.Kind == EventKind.RevoltPrevailed && !entry.Location.IsNone)),
        Prohibition.Adoption => entry.Kind == EventKind.HeirAdopted
            && world.Figures[entry.Subject].CivilizationId == realm,
        // Judged from the reigns themselves, not from any one event.
        Prohibition.Inheritance or Prohibition.OtherHouse or Prohibition.MarriedRuler => false,
        // Asked separately, because it depends on whom.
        Prohibition.Contact => false,
        Prohibition.Coast => entry.Kind is EventKind.RegionClaimed or EventKind.RegionCeded
            && entry.Object == realm && world.Regions[entry.Subject].IsCoastal,
        Prohibition.Mine => entry.Kind == EventKind.SettlementSpecialized && entry.Object == realm
            && world.Settlements[entry.Subject].Specialization == SettlementSpecialization.Mining,
        Prohibition.Recovery => entry.Kind is EventKind.ArtifactRecovered or EventKind.ArtifactFound
            && CameBackTo(world, entry, realm),
        _ => false,
    };
}
