import Head from "next/head";
import { asset } from "@/lib/basePath";
import { GITHUB_URL } from "@/lib/aboutContent";
import AboutSections from "@/components/aboutSections";
import { useMapCount, formatMapCount } from "@/lib/mapCount";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://globia-sigma.vercel.app";

// Platform builds export this page on other origins; keep www tags off them.
const isMainSite = process.env.NEXT_PUBLIC_POKI !== "true" &&
  process.env.NEXT_PUBLIC_COOLMATH !== "true" &&
  process.env.NEXT_PUBLIC_GAMEDISTRIBUTION !== "true" &&
  process.env.NEXT_PUBLIC_SCHOOLGUESSR !== "true" &&
  process.env.NEXT_PUBLIC_6X !== "true";

const TITLE = "About Globia";
const DESCRIPTION = "What Globia is, how to play, every game mode, community maps, ranked duels, and answers to common questions.";

const FAQ = (mapCountText) => [
  ["What is Globia?", "Globia is an interactive 3D Earth geography guessing arena built for fast solo exploration, ranked duels, squad lobbies, quizzes, and daily challenges."],
  ["How many community maps are there?", `${mapCountText} and counting. Players add new maps every day, and anyone can build and share custom maps free.`],
  ["Is Globia free to play?", "Yes. Every mode — singleplayer, ranked 1v1, 2v2 squads, daily challenges, quizzes, and custom rooms — is completely free with zero subscriptions or ads."],
  ["Does it use real Street View?", "Yes. Every round drops you into real Street View imagery with curated road networks per country."],
  ["How does ranked play work?", "Ranked duels use an ELO-style rating. You gain rating when you beat opponents, climb leagues, and track stats on your public Globia explorer dossier."],
  ["Can I play on my phone?", "Yes. Globia is responsive in any mobile browser with touch-first controls on portrait screens."],
  ["How do I report a player or a map?", "Every multiplayer game and community map has a built-in report flow reviewed by moderation tools."],
];

export default function AboutPage() {
  const mapCount = useMapCount();
  const mapCountText = formatMapCount(mapCount, "en-US", "Thousands");

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "AboutPage",
      name: TITLE,
      description: DESCRIPTION,
      url: `${SITE_URL}/about`,
      inLanguage: "en",
      isPartOf: { "@type": "WebSite", name: "Globia", url: SITE_URL },
      about: { "@type": "VideoGame", name: "Globia", url: SITE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Globia",
      url: SITE_URL,
      logo: `${SITE_URL}/globia-square.png`,
      sameAs: [GITHUB_URL],
    },
  ];

  return (
    <div className="aboutPage">
      <Head>
        <title>{`${TITLE} - Geography Guessing Game`}</title>
        <meta name="description" content={DESCRIPTION} />
        {isMainSite && <link rel="canonical" href={`${SITE_URL}/about`} />}
        {!isMainSite && <meta name="robots" content="noindex,nofollow" />}
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={`${SITE_URL}/about`} />
        <meta property="og:image" content={`${SITE_URL}/globia-og.png`} />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="icon" type="image/svg+xml" href={asset("/icon.svg")} />
        <link rel="icon" type="image/x-icon" href={asset("/icon.ico")} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {isMainSite && jsonLd.map((node, i) => (
          <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(node) }} />
        ))}
      </Head>

      <div className="aboutPage__scroll">
        <article className="aboutPage__article">
          <p className="aboutPage__back"><a href="/">← Back to the game</a></p>

          <h1>About Globia</h1>
          <p className="aboutPage__lead">
            Globia is a free, modern geography guessing arena built around a live 3D Earth hub. Drop into real Street View
            roads around the globe, climb ranked 1v1 and 2v2 leagues, challenge friends in private squad lobbies with voice
            comms, compete in daily global seeds, and explore thousands of community maps without paywalls or ads.
          </p>

          <AboutSections mapCount={mapCount} />

          <h2>Questions</h2>
          {FAQ(mapCountText).map(([q, a]) => (
            <div key={q}>
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}

          <h2>Compared with other games</h2>
          <p className="aboutPage__links">
            <a href="/compare-to-geoguessr">Globia vs GeoGuessr</a>
            <a href="/compare-to-openguessr">Globia vs OpenGuessr</a>
            <a href="/compare-to-geotastic">Globia vs Geotastic</a>
          </p>

          <p className="aboutPage__links aboutPage__footerLinks">
            <a href="/">Play Globia</a>
            <a href="/daily">Daily challenge</a>
            <a href="/maps">Community maps</a>
            <a href="/leaderboard">Leaderboard</a>
            <a href="/privacy">Terms and privacy</a>
          </p>
        </article>
      </div>
    </div>
  );
}
