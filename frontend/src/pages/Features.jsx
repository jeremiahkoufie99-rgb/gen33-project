const items = [
  {
    icon: '🗓️',
    title: 'Payout schedule',
    description: 'See whose turn is next and when each member can expect their payout.',
    featured: true,
  },
  {
    icon: '💰',
    title: 'Contribution tracking',
    description: 'See who has paid and who is late, all at a glance.',
    featured: true,
  },
  {
    icon: '🔔',
    title: 'Automatic reminders',
    description: 'Get a friendly nudge before each contribution is due.',
  },
  {
    icon: '🧾',
    title: 'Collector tools',
    description: 'Record payments and keep group details in one place.',
  },
  {
    icon: '📖',
    title: 'Transparent history',
    description: 'Look back at every contribution and payout whenever questions come up.',
  },
  {
    icon: '👥',
    title: 'Group management',
    description: 'Invite members and agree on contribution amounts and cycles together.',
  },
];

const Features = () => (
  <section className="content-page mx-auto w-full max-w-7xl px-6">
    <header className="section-heading">
      <p className="section-kicker">Features</p>
      <h1 className="section-title">A clearer way to save together.</h1>
      <p className="section-description">
        Keep your susu group on the same page, from the first contribution to each payout.
      </p>
    </header>
    <div className="feature-grid">
      {items.map(({ icon, title, description, featured }) => (
        <article className={`feature-card${featured ? ' feature-card--featured' : ''}`} key={title}>
          <span className="feature-icon" aria-hidden="true">{icon}</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </article>
      ))}
    </div>
  </section>
);

export default Features;
