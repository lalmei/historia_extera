using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;

namespace HistoryEngine.World;

/// <summary>Something that was left behind, where it lies, and every place it had been before.</summary>
/// <param name="Work">The object or book, which keeps its name and its past owners.</param>
/// <param name="Copy">The copy that lies there, for a book of which nothing better is left to find.</param>
/// <param name="LostYear">The year this loss happened. What was learned about an earlier one is no help.</param>
/// <param name="Path">
/// The places that kept it, each once and in the order it last left them. The last is where it lies.
/// </param>
internal sealed record LostThing(Artifact Work, TomeCopy? Copy, int LostYear, IReadOnlyList<EntityId> Path)
{
    public EntityId LiesAt => Path[^1];

    /// <summary>The line the chronicle wrote when it was lost.</summary>
    /// <remarks>What was lost with a house of letters has no line of its own, and the line of the house names it.</remarks>
    public EventKind LossEvent
    {
        get
        {
            EntityId house = Copy is null ? Work.Provenance[^1].LostWithId : Copy.LostWithId;
            if (!house.IsNone) return EventKind.HouseOfLettersLost;
            return Copy is null ? EventKind.ArtifactLost : EventKind.ArtifactCopyLost;
        }
    }

    /// <summary>How far along the path a place is, or -1 for one the thing never stood in.</summary>
    public int Rank(EntityId place)
    {
        for (int i = Path.Count - 1; i >= 0; i--)
        {
            if (Path[i] == place) return i;
        }

        return -1;
    }
}

/// <summary>
/// What can still be found, and how it comes back (#229).
/// </summary>
/// <remarks>
/// <para><b>One answer to "may this return", for everything that asks.</b> A search and a lucky
/// spade both go through <see cref="Sought(WorldState, Artifact, int)"/>, so nothing burned, carried
/// off or forbidden by an author can come back by a door that forgot to check.</para>
///
/// <para><b>An object comes back as itself; a copy comes back as another copy.</b> The crown is the
/// same crown, with a gap in its provenance. A lost copy stays lost in the record, because a reading
/// was once lost with it, and what a finder brings home is written beside it.</para>
/// </remarks>
internal static class LostThings
{
    /// <summary>Yearly chance that what lies under a living town is come upon.</summary>
    /// <remarks>
    /// Once in two thousand years of people living over it, so it stays a wonder and never the
    /// ordinary way back. Somebody who goes looking is the ordinary way.
    /// </remarks>
    private const double UnearthChance = 0.0005;

    /// <summary>
    /// What there is to find of this work this year, or null when there is nothing, no need, or a
    /// people whose author wrote that what they lost stays lost.
    /// </summary>
    public static LostThing? Sought(WorldState world, Artifact work, int year) =>
        Sought(work) is { } thing && !Forbidden(world, thing, year) ? thing : null;

    /// <summary>Whether some people this thing once belonged to forbid its return.</summary>
    internal static bool Forbidden(WorldState world, LostThing thing, int year)
    {
        if (world.History is not { } history) return false;
        if (thing.Copy is { } copy) return Bars(world.Settlements[copy.SettlementId].FoundedBy);

        foreach (ArtifactHolding holding in thing.Work.Provenance)
        {
            if (Bars(KeptBy(world, holding))) return true;
        }

        return false;

        bool Bars(EntityId realm) => !realm.IsNone && history.Forbids(realm, Prohibition.Recovery, year);
    }

    /// <summary>Whether a thing had been in a people's hands before a year.</summary>
    internal static bool WasOf(WorldState world, Artifact work, EntityId realm, int year)
    {
        foreach (ArtifactHolding holding in work.Provenance)
        {
            if (holding.Year < year && KeptBy(world, holding) == realm) return true;
        }

        return false;
    }

    /// <summary>The people of the owner, or of the town that kept a thing nobody owned.</summary>
    private static EntityId KeptBy(WorldState world, ArtifactHolding holding)
    {
        if (!holding.OwnerId.IsNone) return world.Figures[holding.OwnerId].CivilizationId;
        return holding.SettlementId.IsNone ? EntityId.None : world.Settlements[holding.SettlementId].FoundedBy;
    }

    /// <summary>What there is to find of this work, whatever any author wrote about it.</summary>
    /// <remarks>
    /// The original first. A copy is worth a search only when nobody can read the work anywhere, and
    /// then the one lost last is looked for, because it is the one somebody remembers.
    /// </remarks>
    public static LostThing? Sought(Artifact work)
    {
        if (work.IsExtant) return null;
        if (work.Fate == LossFate.LeftBehind)
        {
            return new LostThing(work, null, work.LostYear!.Value, PathOf(work));
        }

        if (work.TomeContents is not TomeContents contents) return null;

        TomeCopy? last = null;
        foreach (TomeCopy copy in contents.Copies)
        {
            if (copy.IsExtant) return null;
            if (copy.LostFate != LossFate.LeftBehind) continue;
            if (last is null || copy.LostYear > last.LostYear) last = copy;
        }

        return last is null ? null : new LostThing(work, last, last.LostYear!.Value, PathOf(contents, last));
    }

    private static List<EntityId> PathOf(Artifact work)
    {
        var path = new List<EntityId>();
        foreach (ArtifactHolding holding in work.Provenance)
        {
            if (holding.SettlementId.IsNone) continue;
            path.Remove(holding.SettlementId);
            path.Add(holding.SettlementId);
        }

        return path;
    }

    /// <summary>The towns a copy came through, read back from each to the exemplar it was made from.</summary>
    private static List<EntityId> PathOf(TomeContents contents, TomeCopy copy)
    {
        var path = new List<EntityId> { copy.SettlementId };
        EntityId source = copy.SourceSettlementId;
        for (int i = contents.Copies.IndexOf(copy) - 1; !path.Contains(source); i--)
        {
            path.Insert(0, source);
            while (i >= 0 && contents.Copies[i].SettlementId != source) i--;
            if (i < 0) break;
            source = contents.Copies[i].SourceSettlementId;
        }

        return path;
    }

    /// <summary>The living town on the spot where a place stood, or null where nobody lives now.</summary>
    /// <remarks>
    /// Most towns that were given up have another on the same ground within a few lifetimes. It has
    /// its own name and record, and what the first one left is still under it.
    /// </remarks>
    public static Settlement? TownAt(WorldState world, EntityId place)
    {
        Settlement old = world.Settlements[place];
        if (old.IsActive) return old;

        foreach (Settlement town in world.Settlements)
        {
            if (town.IsActive && town.X == old.X && town.Z == old.Z) return town;
        }

        return null;
    }

    /// <summary>Somebody who went looking brings the thing home with them, and owns it.</summary>
    public static void BringHome(WorldState world, LostThing thing, Figure finder, int year)
    {
        EntityId home = world.ResidenceOf(finder);
        Settlement? standing = TownAt(world, thing.LiesAt);
        Return(world, thing, home, finder.Id, "found and brought home", year);

        world.Chronicle.Record(
            year,
            EventKind.ArtifactRecovered,
            thing.Work.Id,
            obj: finder.Id,
            location: thing.LiesAt,
            extra: standing is null || standing.Id == thing.LiesAt || standing.Id == home
                ? new[] { home }
                : new[] { home, standing.Id },
            data: Voice(thing));
    }

    /// <summary>Lets the people of each town come on what lies under it, once in a great while.</summary>
    /// <remarks>
    /// Rolled on a fork of the thing and the year. Whoever was still looking for it learns that there
    /// is nothing left to look for.
    /// </remarks>
    public static void Unearth(WorldState world, int year)
    {
        foreach (Artifact work in world.Artifacts)
        {
            if (work.IsExtant) continue;
            IRng rng = world.Root.Fork("lost-unearthed", work.Id.ToDiscriminator()).Fork("year", year);
            if (!rng.Chance(UnearthChance)) continue;
            if (Sought(world, work, year) is not { } thing || thing.LostYear >= year) continue;
            if (TownAt(world, thing.LiesAt) is not { } town) continue;

            TurnUp(world, thing, town, year);
            Quests.Overtaken(world, work, year);
        }
    }

    /// <summary>The people of a town come on what lies under it. The town keeps it.</summary>
    public static void TurnUp(WorldState world, LostThing thing, Settlement town, int year)
    {
        Return(world, thing, town.Id, EntityId.None, "found where it had been left", year);

        world.Chronicle.Record(
            year,
            EventKind.ArtifactFound,
            thing.Work.Id,
            location: town.Id,
            extra: town.Id == thing.LiesAt ? null : new[] { thing.LiesAt },
            data: Voice(thing));
    }

    /// <remarks>
    /// The limits on what a town keeps are not asked, as they are not for plunder: nobody turns away
    /// a crown because the town already has three.
    /// </remarks>
    private static void Return(
        WorldState world, LostThing thing, EntityId town, EntityId owner, string how, int year)
    {
        if (thing.Copy is null)
        {
            thing.Work.Recover(town, owner, year, how);
        }
        else
        {
            thing.Work.TomeContents!.RecoverCopy(thing.Copy, year, town);
        }
    }

    private static DetMap<string, string>? Voice(LostThing thing) =>
        thing.Copy is null ? null : Chronicle.Data((Narration.VoiceDataKey, "copy"));
}
