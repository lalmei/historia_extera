using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;
using HistoryEngine.World;

namespace HistoryEngine.Naming;

/// <summary>
/// Names everything from per-culture Markov languages.
/// </summary>
/// <remarks>
/// <para>Each culture gets a <see cref="NamingLanguage"/> derived from its language seed, and every
/// name is a pure function of that language plus the entity's id. Two consequences worth being
/// explicit about:</para>
///
/// <list type="bullet">
///   <item><description>A culture's names are <b>coherent</b> because they all come from one
///   blended model with one set of sound shifts — its kings, cities and dynasties sound related
///   without any of them being told to.</description></item>
///   <item><description>Names are <b>stable</b> under unrelated change. Adding a system, or
///   founding one more settlement earlier in the run, cannot alter any existing name, because no
///   name depends on anything but its own id.</description></item>
/// </list>
///
/// <para>Both the languages and the generated names are memoised. That is pure memoisation of a
/// deterministic function, so it cannot affect reproducibility — and it matters in practice
/// because <c>WorldState.NameOf</c> is called repeatedly per entity while narrating and exporting,
/// and there are over a thousand regions in a default world.</para>
/// </remarks>
public sealed class MarkovNameGenerator : INameGenerator
{
    private readonly ulong _worldSeed;
    private readonly Dictionary<ulong, NamingLanguage> _languages = new();
    private readonly Dictionary<EntityId, string> _names = new();
    private readonly Dictionary<WorldNameRole, string> _worldNames = new();

    /// <summary>
    /// The language geography is named in.
    /// </summary>
    /// <remarks>
    /// Derived from the world seed rather than any culture's, so region names are older than and
    /// independent of every realm that comes to hold them.
    /// </remarks>
    private readonly Lazy<NamingLanguage> _worldLanguage;

    public MarkovNameGenerator(ulong worldSeed)
    {
        _worldSeed = worldSeed;
        _worldLanguage = new Lazy<NamingLanguage>(
            () => NamingLanguage.Derive(Hash.Combine(worldSeed, Hash.OfString("lang.world"))));
    }

    /// <summary>Names an author wrote down, handed out in order and once each, by language.</summary>
    private readonly Dictionary<ulong, Queue<string>> _towns = new();
    private readonly Dictionary<ulong, Queue<string>> _houses = new();

    /// <summary>Names of the author's own people, which nobody invented may carry.</summary>
    private readonly Dictionary<ulong, HashSet<string>> _persons = new();

    /// <summary>
    /// Gives a culture the language its author wrote, before anything of it is named.
    /// </summary>
    /// <remarks>
    /// <para>Kept here rather than in a second generator because the export and the holy sites ask
    /// this class for a culture's language, and would describe a derived one if it did not know.</para>
    ///
    /// <para>Listed towns and houses are the one place a name depends on what was named before it:
    /// the first town founded takes the first name written. A run founds things in one order, so the
    /// result is as reproducible as the run.</para>
    /// </remarks>
    internal void Teach(ulong languageSeed, AuthoredPeople people)
    {
        var towns = new Queue<string>();

        // A town its history founds later is named then. Handing its name out before would put two
        // places of that name on the map.
        var written = new List<string>();
        var persons = new HashSet<string>(StringComparer.Ordinal);
        foreach (AuthoredFact fact in people.History?.Facts ?? Array.Empty<AuthoredFact>())
        {
            if (fact.Kind == FactKind.TownFounded && fact.Name is not null) written.Add(fact.Name);
            if (fact.Kind is FactKind.Ruler or FactKind.Figure && fact.Name is not null) persons.Add(fact.Name);
        }

        if (people.Capital is not null) towns.Enqueue(people.Capital);

        if (people.Language is { } language)
        {
            bool listed = people.Corpus is not null && language.Use != LanguageUse.StyleOnly;
            var corpora = new List<(NameCorpus, int)>();
            if (people.Corpus is not null) corpora.Add((people.Corpus, 1));
            for (int i = 0; i < language.Blend.Count; i++)
            {
                // The first family named leads, as the first pick of a rolled blend does.
                corpora.Add((NameCorpus.Load(language.Blend[i]), i == 0 ? 6 : 2));
            }

            _languages[languageSeed] = NamingLanguage.Authored(
                languageSeed, corpora, listed, topUp: language.Use == LanguageUse.ListFirst);

            if (listed)
            {
                foreach (string place in people.Corpus!.Places)
                {
                    if (place != people.Capital && !written.Contains(place)) towns.Enqueue(place);
                }
            }
        }

        _towns[languageSeed] = towns;
        _houses[languageSeed] = new Queue<string>(people.Houses);
        if (persons.Count > 0) _persons[languageSeed] = persons;
    }

    private static string? Next(Dictionary<ulong, Queue<string>> lists, ulong languageSeed) =>
        lists.TryGetValue(languageSeed, out Queue<string>? left) && left.Count > 0 ? left.Dequeue() : null;

    public ulong LanguageSeedFor(EntityId cultureId) =>
        Hash.Combine(_worldSeed, Hash.SplitMix64((ulong)cultureId.ToDiscriminator()));

    /// <summary>The language a culture speaks. Exposed so the export can describe it.</summary>
    public NamingLanguage LanguageOf(Culture culture) => LanguageFor(culture.LanguageSeed);

    public NamingLanguage LanguageFor(ulong languageSeed)
    {
        if (_languages.TryGetValue(languageSeed, out NamingLanguage? cached)) return cached;

        NamingLanguage language = NamingLanguage.Derive(languageSeed);
        _languages[languageSeed] = language;
        return language;
    }

    public string ForCulture(EntityId id) =>
        Memoise(id, () =>
        {
            NamingLanguage language = LanguageFor(LanguageSeedFor(id));
            return language.People(StreamFor(language.Seed, "culture", id));
        });

    /// <summary>
    /// A civilization's name.
    /// </summary>
    /// <remarks>
    /// An ethnonym — civilizations are named for their people. A place name or an English
    /// construction like "the Vethric Empire" would undercut the invented language at the most
    /// visible point in the whole chronicle.
    /// </remarks>
    public string ForCivilization(EntityId id, Culture culture) =>
        Memoise(id, () =>
        {
            NamingLanguage language = LanguageOf(culture);
            return language.People(StreamFor(language.Seed, "civilization", id));
        });

    public string ForSettlement(EntityId id, Culture culture) =>
        Memoise(id, () =>
        {
            NamingLanguage language = LanguageOf(culture);
            return Next(_towns, language.Seed)
                ?? language.Place(StreamFor(language.Seed, "settlement", id));
        });

    public string ForFigure(EntityId id, Culture culture, Sex sex) =>
        Memoise(id, () =>
        {
            NamingLanguage language = LanguageOf(culture);
            string name = language.Person(StreamFor(language.Seed, "figure", id), sex);
            if (!_persons.TryGetValue(language.Seed, out HashSet<string>? written)) return name;

            // A list can be short and mostly written names, so there is a limit to asking again.
            for (int again = 1; written.Contains(name) && again <= 200; again++)
            {
                name = language.Person(StreamFor(language.Seed, "figure-" + again, id), sex);
            }

            return name;
        });

    public string ForRegion(EntityId id, Biome biome) =>
        Memoise(id, () =>
        {
            NamingLanguage language = _worldLanguage.Value;
            return language.Place(StreamFor(language.Seed, "region", id));
        });

    /// <summary>
    /// A body name in the same tongue the geography is named in.
    /// </summary>
    /// <remarks>
    /// The world language is older than every culture, so the planet a history is set on sounds
    /// like its river valleys rather than like whoever founds the first city. Forked by role
    /// rather than by an entity id, because the world is not an entity — there is one of it.
    /// </remarks>
    public string ForWorld(WorldNameRole role)
    {
        if (_worldNames.TryGetValue(role, out string? cached)) return cached;

        NamingLanguage language = _worldLanguage.Value;
        IRng stream = new Pcg32(language.Seed).Fork("name.world." + role);
        string name = language.Place(stream);
        _worldNames[role] = name;
        return name;
    }

    public string ForDynasty(EntityId id, Culture culture) =>
        Memoise(id, () =>
        {
            NamingLanguage language = LanguageOf(culture);
            return Next(_houses, language.Seed)
                ?? language.Dynasty(StreamFor(language.Seed, "dynasty", id));
        });

    /// <summary>
    /// A faith's name.
    /// </summary>
    /// <remarks>
    /// From the people-name model rather than the place model: faiths are called after the people
    /// who first held them far more often than after the town it started in, and an ethnonym is
    /// what lets the chronicle say "the Semnoi" the way it says "the Vethric".
    /// </remarks>
    public string ForReligion(EntityId id, Culture culture) =>
        Memoise(id, () =>
        {
            NamingLanguage language = LanguageOf(culture);
            return language.People(StreamFor(language.Seed, "religion", id));
        });

    /// <summary>
    /// The place-name in "Temple of Kireth" or "Monastery of Bergajarvi".
    /// </summary>
    public string ForHolySite(EntityId id, Culture culture) =>
        Memoise(id, () =>
        {
            NamingLanguage language = LanguageOf(culture);
            return language.Place(StreamFor(language.Seed, "holy-site", id));
        });

    /// <summary>
    /// The stream one name is drawn from: language seed, purpose, and entity id.
    /// </summary>
    /// <remarks>
    /// A fresh stream per name is what makes each name depend on nothing but its own identity.
    /// Threading one stream through a naming pass would be cheaper and would make every name
    /// depend on how many were requested before it.
    /// </remarks>
    private static IRng StreamFor(ulong languageSeed, string purpose, EntityId id) =>
        new Pcg32(languageSeed).Fork("name." + purpose, id.ToDiscriminator());

    private string Memoise(EntityId id, Func<string> generate)
    {
        if (_names.TryGetValue(id, out string? cached)) return cached;

        string name = generate();
        _names[id] = name;
        return name;
    }
}
