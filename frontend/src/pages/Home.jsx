import { Link } from 'react-router-dom';

const Home = () => (
  <div className="home-page">
    <section className="marketing-hero">
      <div className="hero-grid mx-auto w-full max-w-7xl px-6">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> A clearer way to save together</p>
          <h1 className="hero-title">
            Small contributions. <em>Shared progress.</em>
          </h1>
          <p className="hero-description">
            Bring your Susu circle together with a calm, organized space for
            keeping track of members, contribution cycles, and the plans you
            make as a group.
          </p>
          <div className="hero-actions">
            <Link className="btn btn-primary" to="/register">Create your account <span aria-hidden="true">→</span></Link>
            <Link className="btn btn-outline" to="/features">Explore the features</Link>
          </div>
          <p className="hero-footnote">
            The screens are ready to explore; live account and savings data require the backend API.
          </p>
        </div>

        <div className="hero-visual" aria-label="Illustration of the SusuPro dashboard">
          <div className="preview-window">
            <div className="preview-window-top">
              <span className="preview-dots" aria-hidden="true"><span /><span /><span /></span>
              <span className="preview-label">SUSUPRO · GROUP OVERVIEW</span>
            </div>
            <div className="preview-content">
              <p className="preview-greeting">Your circle at a glance</p>
              <p className="preview-balance">Savings overview</p>
              <p className="preview-balance-label">A visual preview — no live balances shown</p>
              <div className="preview-chart" aria-hidden="true">
                {[34, 48, 41, 65, 53, 78, 62, 88].map((height, index) => (
                  <span
                    className={`preview-bar${index === 7 ? ' highlight' : ''}`}
                    key={`bar-${index}`}
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
              <div className="preview-activity">
                <div>
                  <p className="preview-activity-title">Contribution cycle</p>
                  <p className="preview-activity-subtitle">A clear view of your group’s rhythm</p>
                </div>
                <span className="preview-activity-tag">PREVIEW</span>
              </div>
            </div>
          </div>
          <div className="hero-note">Designed around your circle</div>
        </div>
      </div>
    </section>

    <section className="trust-strip" aria-label="Product principles">
      <div className="trust-strip-inner mx-auto w-full max-w-7xl px-6">
        <p className="trust-caption">Made for community saving</p>
        <div className="trust-items">
          <span><b className="trust-check">✓</b> Clear contribution cycles</span>
          <span><b className="trust-check">✓</b> Member-first organization</span>
          <span><b className="trust-check">✓</b> Simple, responsive access</span>
        </div>
      </div>
    </section>

    <section className="section-pad mx-auto w-full max-w-7xl px-6">
      <div className="section-heading">
        <p className="section-kicker">A thoughtful toolkit</p>
        <h2 className="section-title">Keep the important details in one place.</h2>
        <p className="section-description">
          SusuPro is being shaped around the practical needs of community savings
          groups: clarity, shared understanding, and less time spent tracking details.
        </p>
      </div>
      <div className="feature-grid">
        <article className="feature-card">
          <span className="feature-icon" aria-hidden="true">◎</span>
          <h3>Know your circle</h3>
          <p>Keep member information and group structure organized as your circle grows.</p>
        </article>
        <article className="feature-card">
          <span className="feature-icon" aria-hidden="true">↗</span>
          <h3>Follow each cycle</h3>
          <p>Make contribution rounds easier to understand for everyone involved.</p>
        </article>
        <article className="feature-card">
          <span className="feature-icon" aria-hidden="true">⌂</span>
          <h3>Use it wherever you are</h3>
          <p>A responsive interface keeps the experience comfortable on phones and desktops.</p>
        </article>
      </div>
    </section>
  </div>
);

export default Home;
