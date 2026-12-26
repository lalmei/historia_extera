using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;

namespace HistoryEngine.World;

/// <summary>
/// The adopted heir of a realm that follows <see cref="SuccessionLaw.Adoptive"/>.
/// </summary>
/// <remarks>
/// <para>The law passes the crown to the worthiest rather than to blood, but only if the ruler says
/// who that is while they can still say it. So the interesting fact is a date: a ruler who names
/// someone at fifty leaves a quiet succession, and one who puts it off leaves a contested one.</para>
///
/// <para>Nothing here runs, and no number is drawn, in a realm under any other law.</para>
/// </remarks>
public static class Adoption
{
    /// <summary>Age at which a ruler starts to think about it, and at which it presses hardest.</summary>
    private const double EarliestAge = 30.0;
    private const double PressingAge = 60.0;

    /// <summary>Yearly chance of naming someone at either end of that span.</summary>
    private const double LeastChance = 0.03;
    private const double MostChance = 0.20;

    /// <summary>How much younger an heir must be. A successor of one's own age settles nothing.</summary>
    private const int YearsYounger = 8;

    /// <summary>What having served the realm in an office is worth beside being liked.</summary>
    private const double Service = 1.35;

    /// <summary>
    /// The heir this realm's ruler has adopted, if they are alive and free to take the throne.
    /// </summary>
    public static Figure? HeirOf(WorldState world, Civilization civilization)
    {
        if (!world.Figures.Contains(civilization.HeirId)) return null;

        Figure heir = world.Figures[civilization.HeirId];
        return heir.IsAlive && !Succession.HoldsAThrone(world, heir) ? heir : null;
    }

    /// <summary>Gives a sitting ruler with no heir their yearly chance to adopt one.</summary>
    public static void Consider(
        WorldState world, Civilization civilization, Culture culture, int year, IRng rng)
    {
        if (culture.Succession != SuccessionLaw.Adoptive) return;
        if (!world.Figures.Contains(civilization.CurrentRulerId)) return;
        if (HeirOf(world, civilization) is not null) return;
        if (world.History?.Forbids(civilization.Id, Prohibition.Adoption, year) == true) return;

        civilization.HeirId = EntityId.None;

        Figure ruler = world.Figures[civilization.CurrentRulerId];
        if (ruler.AgeIn(year) < EarliestAge) return;

        double chance = DetMath.Lerp(
            LeastChance,
            MostChance,
            DetMath.Clamp01(DetMath.InverseLerp(EarliestAge, PressingAge, ruler.AgeIn(year))));
        if (!rng.Chance(chance)) return;

        List<Figure> worthy = Worthiest(world, civilization, culture, ruler);
        if (world.History is { } held) worthy.RemoveAll(one => !held.Casting.MayReign(world, civilization, one, year));
        if (worthy.Count == 0) return;

        // Usually the first of them. A ruler's eye is not the realm's, and the others know it.
        Figure heir = worthy[0];
        for (int i = 0; i < worthy.Count && i < Succession.ElectorateSize; i++)
        {
            heir = worthy[i];
            if (rng.Chance(0.6)) break;
        }

        Adopt(world, civilization, ruler, heir, year);
    }

    /// <summary>
    /// Everyone in the realm who could be handed it, worthiest first, whatever family they are of.
    /// </summary>
    /// <param name="ruler">
    /// Whoever is choosing, or null once there is nobody left to choose and the realm must.
    /// </param>
    public static List<Figure> Worthiest(
        WorldState world, Civilization civilization, Culture culture, Figure? ruler, EntityId exclude = default)
    {
        Disposition wanted = Succession.Wanted(world, civilization, culture);
        var ranked = new List<(Figure Figure, double Worth)>();

        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive || figure.CivilizationId != civilization.Id) continue;
            if (figure.Id == exclude || figure.AgeIn(world.Year) < Succession.MajorityAge) continue;
            if (Succession.HoldsAThrone(world, figure)) continue;

            if (ruler is not null
                && (figure.Id == ruler.SpouseId || figure.BirthYear < ruler.BirthYear + YearsYounger))
            {
                continue;
            }

            double worth = Succession.Favour(figure, wanted);
            if (Served(figure)) worth *= Service;
            ranked.Add((figure, worth));
        }

        ranked.Sort((a, b) =>
        {
            int byWorth = b.Worth.CompareTo(a.Worth);
            return byWorth != 0 ? byWorth : a.Figure.Id.CompareTo(b.Figure.Id);
        });

        var line = new List<Figure>(ranked.Count);
        foreach ((Figure figure, _) in ranked) line.Add(figure);
        return line;
    }

    /// <summary>A consort holds a place, not a charge.</summary>
    private static bool Served(Figure figure)
    {
        foreach (OfficeHolding held in figure.Offices)
        {
            if (held.Kind != OfficeKind.Consort) return true;
        }

        return false;
    }

    internal static void Adopt(
        WorldState world, Civilization civilization, Figure ruler, Figure heir, int year)
    {
        civilization.HeirId = heir.Id;

        // Written before the heir changes house, so a birth house this empties closes after the
        // adoption that emptied it.
        world.Chronicle.Record(
            year,
            EventKind.HeirAdopted,
            ruler.Id,
            obj: heir.Id,
            location: civilization.CapitalId,
            extra: new[] { civilization.Id });

        Houses.JoinByAdoption(world, heir, ruler.DynastyId, year);
    }
}
