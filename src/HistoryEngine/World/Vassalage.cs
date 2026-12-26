using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Systems;

namespace HistoryEngine.World;

/// <summary>
/// Realms sworn to other realms: who is, what it changes, and how it begins and ends.
/// </summary>
/// <remarks>
/// <para><b>One step deep.</b> A vassal has no vassals and no allies of its own, and an overlord is
/// nobody's vassal. A realm that swears lets go of whoever had sworn to it. So there is never a chain to
/// follow, and never a circle.</para>
///
/// <para><b>Every question is answered "as before" without the feature.</b> The other systems ask here
/// through a handful of calls, and each returns the neutral answer when
/// <see cref="FeatureStates.Vassals"/> is null.</para>
///
/// <para><b>A people somebody wrote is left out</b>, on both ends of an oath: whose realm it is was their
/// author's to say.</para>
/// </remarks>
public static class Vassalage
{
    /// <summary>How much stronger a victor must be before the beaten side can only bend the knee.</summary>
    private const double BeatenRatio = 1.3;

    /// <summary>The most vassals one realm can keep in hand.</summary>
    internal const int MostVassals = 4;

    /// <summary>What tribute costs the realm that pays it, as a share of the people it can feed.</summary>
    private const double TributeShare = 0.04;

    /// <summary>The most a realm can live on what others pay it.</summary>
    private const double MostFromTribute = 0.05;

    /// <summary>The oath a realm is under, or null.</summary>
    public static Homage? OathOf(WorldState world, EntityId vassal)
    {
        if (world.Features.Vassals is not { } state) return null;

        // The open ones are few and the newest are last.
        for (int i = state.Homages.Count - 1; i >= 0; i--)
        {
            Homage homage = state.Homages[i];
            if (homage.IsOpen && homage.VassalId == vassal) return homage;
        }

        return null;
    }

    public static EntityId OverlordOf(WorldState world, EntityId realm) =>
        OathOf(world, realm)?.OverlordId ?? EntityId.None;

    /// <summary>Those sworn to a realm, oldest oath first.</summary>
    public static List<Homage> SwornTo(WorldState world, EntityId overlord)
    {
        var sworn = new List<Homage>();
        if (world.Features.Vassals is not { } state) return sworn;

        foreach (Homage homage in state.Homages)
        {
            if (homage.IsOpen && homage.OverlordId == overlord) sworn.Add(homage);
        }

        return sworn;
    }

    /// <summary>Whether an author wrote this people, in which case it neither swears nor is sworn to.</summary>
    internal static bool IsWritten(WorldState world, EntityId realm) => world.Peoples?.IsWritten(realm) == true;

    internal static bool IsFighting(WorldState world, EntityId realm)
    {
        foreach (War war in world.ActiveWars())
        {
            if (war.Involves(realm)) return true;
        }

        return false;
    }

    // -----------------------------------------------------------------------
    // What the other systems ask
    // -----------------------------------------------------------------------

    /// <summary>Whether an oath keeps two realms from swearing an alliance. A vassal has no friends of its own.</summary>
    public static bool BarsAlliance(WorldState world, Civilization a, Civilization b) =>
        world.Features.Vassals is not null
        && (OathOf(world, a.Id) is not null || OathOf(world, b.Id) is not null);

    /// <summary>Whether an oath keeps one realm from declaring war on another this year.</summary>
    /// <remarks>
    /// A vassal's wars are its overlord's to declare. And whoever is at peace with an overlord, by
    /// alliance or by truce, is at peace with those under it.
    /// </remarks>
    public static bool BarsWar(WorldState world, Civilization aggressor, Civilization target, int year)
    {
        if (world.Features.Vassals is null) return false;
        if (OathOf(world, aggressor.Id) is not null) return true;

        EntityId lord = OverlordOf(world, target.Id);
        if (lord.IsNone) return false;
        if (lord == aggressor.Id) return true;

        Civilization overlord = world.Civilizations[lord];
        return Diplomacy.AreAllied(aggressor, overlord) || Diplomacy.TruceHolds(aggressor, overlord, year);
    }

    /// <summary>What tribute, paid or received, does to the number of people a realm can feed.</summary>
    public static double Purse(WorldState world, EntityId realm) =>
        world.Features.Vassals?.Purses.GetOrDefault(realm, 1.0) ?? 1.0;

    /// <summary>
    /// Brings to a new war those whom an oath binds to one side of it: the overlord of whoever was
    /// attacked, then the vassals of everybody in it.
    /// </summary>
    internal static void CallBanners(WorldState world, War war, int year)
    {
        if (world.Features.Vassals is not { } state) return;

        // Over a war that is itself about an oath, the overlord is already in it.
        EntityId protector = OverlordOf(world, war.DefenderId);
        if (!protector.IsNone) Bring(protector, war.DefenderId, attacking: false, asVassal: false);

        foreach (EntityId lord in new List<EntityId>(war.Attackers)) Follow(lord, attacking: true);
        foreach (EntityId lord in new List<EntityId>(war.Defenders)) Follow(lord, attacking: false);

        void Follow(EntityId lord, bool attacking)
        {
            foreach (Homage homage in SwornTo(world, lord)) Bring(homage.VassalId, lord, attacking, asVassal: true);
        }

        void Bring(EntityId realmId, EntityId forId, bool attacking, bool asVassal)
        {
            Civilization realm = world.Civilizations[realmId];
            if (!realm.IsActive || realm.CurrentRulerId.IsNone || IsFighting(world, realmId)) return;
            if (world.History is { } history)
            {
                if (history.Forbids(realmId, Prohibition.War, year)) return;
                foreach (EntityId enemy in attacking ? war.Defenders : war.Attackers)
                {
                    if (history.KeepsPeace(realmId, enemy, year)) return;
                }
            }

            Warfare.Join(world, war, realm, world.Civilizations[forId], attacking, year);
            state.Calls.Add(new BannerCall(war.Id, realmId, forId, asVassal));
        }
    }

    /// <summary>
    /// Whether the beaten side of a war swears itself to the victor in place of giving up land.
    /// </summary>
    /// <returns>True when it did, and the peace takes nothing else from it.</returns>
    internal static bool SwearsAfter(
        WorldState world, War war, IReadOnlyList<EntityId> winners, Civilization loser, int spoils, int year)
    {
        if (world.Features.Vassals is null || spoils == 0 || IsWritten(world, loser.Id)) return false;

        // Only whoever the war was between. A realm that came to help loses land like anybody.
        if (loser.Id != war.AggressorId && loser.Id != war.DefenderId) return false;

        // A vassal that wins, wins for its overlord, if its overlord came.
        Civilization victor = world.Civilizations[winners[0]];
        EntityId above = OverlordOf(world, victor.Id);
        if (!above.IsNone)
        {
            if (!winners.Contains(above)) return false;
            victor = world.Civilizations[above];
        }

        if (!victor.IsActive || victor.Id == loser.Id || IsWritten(world, victor.Id)) return false;
        if (SwornTo(world, victor.Id).Count >= MostVassals) return false;

        Homage? held = OathOf(world, loser.Id);
        if (held?.OverlordId == victor.Id) return false;

        int theirs = Diplomacy.Levy(world, loser);
        if (Diplomacy.Levy(world, victor) < theirs * BeatenRatio) return false;

        IRng rng = world.Root.Fork("homage-after-war", war.Id.ToDiscriminator());
        double chance = war.Cause switch
        {
            CasusBelli.Homage => 1.0,
            CasusBelli.ReligiousWar => 0.12,
            CasusBelli.Conquest => 0.35,
            _ => 0.30,
        };

        // A realm the peace would have swallowed whole has nothing left to offer but itself.
        if (loser.TerritoryRegionIds.Count <= spoils) chance = Math.Max(chance, 0.75);
        if (!rng.Chance(chance)) return false;

        if (held is not null) Close(world, held, HomageEnd.Wrested, year);
        Swear(world, loser, victor, HomageCause.Beaten, year, war.Id, null);
        return true;
    }

    /// <summary>Lets go of every oath a fallen realm was part of.</summary>
    internal static void Fallen(WorldState world, Civilization realm, int year)
    {
        if (OathOf(world, realm.Id) is { } own) Close(world, own, HomageEnd.VassalGone, year);
        Release(world, realm, year, "when its overlord fell");
    }

    // -----------------------------------------------------------------------
    // Beginnings and ends
    // -----------------------------------------------------------------------

    internal static void Swear(
        WorldState world, Civilization vassal, Civilization overlord, HomageCause cause, int year,
        EntityId war, string? because)
    {
        Release(world, vassal, year, "when its overlord bent the knee in turn");

        foreach (EntityId ally in new List<EntityId>(vassal.Allies.Keys))
        {
            HistoryLock.BreakAlliance(world, vassal, world.Civilizations[ally], year);
        }

        world.Features.Vassals!.Homages.Add(new Homage(vassal.Id, overlord.Id, year, cause) { WarId = war });

        // An oath settles the quarrel for a while. What it does to the opinion of whoever had to swear
        // it is Warfare's business, and the drift's.
        Diplomacy.SwearTruce(vassal, overlord, year + 5);

        var data = new DetMap<string, string>();
        if (because is not null) data["cause"] = because;
        var extra = new List<EntityId>();
        if (!war.IsNone) extra.Add(war);
        if (world.NamePerson(data, "ruler", vassal.CurrentRulerId)) extra.Add(vassal.CurrentRulerId);

        world.Chronicle.Record(
            year, EventKind.HomageSworn, vassal.Id, obj: overlord.Id,
            extra: extra.Count == 0 ? null : extra, data: data.Count == 0 ? null : data);
    }

    /// <summary>Frees everybody sworn to a realm that can no longer be sworn to.</summary>
    private static void Release(WorldState world, Civilization overlord, int year, string cause)
    {
        foreach (Homage homage in SwornTo(world, overlord.Id))
        {
            Close(world, homage, HomageEnd.OverlordGone, year);
            Freed(world, homage, year, cause);
        }
    }

    internal static void Close(WorldState world, Homage homage, HomageEnd end, int year)
    {
        homage.Until = year;
        homage.End = end;
        world.Features.Vassals!.Purses.Remove(homage.VassalId);
    }

    internal static void Freed(WorldState world, Homage homage, int year, string cause)
    {
        var data = Chronicle.Data(("cause", cause));
        if (year > homage.Since) data["years"] = Chronicle.Years(year - homage.Since);

        world.Chronicle.Record(
            year, EventKind.VassalFreed, homage.VassalId, obj: homage.OverlordId, data: data);
    }

    /// <summary>Takes a vassal's whole country into its overlord's.</summary>
    internal static void Annex(WorldState world, Homage homage, string cause, int year)
    {
        Civilization vassal = world.Civilizations[homage.VassalId];
        Civilization overlord = world.Civilizations[homage.OverlordId];

        Close(world, homage, HomageEnd.Annexed, year);
        world.Chronicle.Record(
            year, EventKind.VassalAnnexed, vassal.Id, obj: overlord.Id,
            data: Chronicle.Data(("years", Chronicle.Years(year - homage.Since)), ("cause", cause)));

        // The seat goes last, or the crown would move from town to town on its way out.
        EntityId seat = world.Settlements.Contains(vassal.CapitalId)
            ? world.Settlements[vassal.CapitalId].RegionId
            : EntityId.None;

        foreach (EntityId region in new List<EntityId>(vassal.TerritoryRegionIds))
        {
            if (region != seat) Realms.TransferRegion(world, world.Regions[region], vassal, overlord, year);
        }

        if (!seat.IsNone) Realms.TransferRegion(world, world.Regions[seat], vassal, overlord, year);
        if (Realms.IsFinished(world, vassal)) Realms.Fall(world, vassal, year, "joined to its overlord's realm", overlord.Id);
    }

    /// <summary>Counts again what every realm pays and is paid.</summary>
    internal static void CountTribute(WorldState world)
    {
        VassalState state = world.Features.Vassals!;
        state.Purses.Clear();

        foreach (Homage homage in state.Homages)
        {
            if (!homage.IsOpen) continue;

            Civilization vassal = world.Civilizations[homage.VassalId];
            Civilization overlord = world.Civilizations[homage.OverlordId];
            state.Purses[vassal.Id] = 1.0 - TributeShare;

            double gain = TributeShare * vassal.Population / Math.Max(1, overlord.Population);
            state.Purses[overlord.Id] =
                Math.Min(1.0 + MostFromTribute, state.Purses.GetOrDefault(overlord.Id, 1.0) + gain);
        }
    }
}
