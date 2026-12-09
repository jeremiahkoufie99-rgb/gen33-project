import { Link } from 'react-router-dom';

const About = () => (
  <section className="content-page mx-auto w-full max-w-7xl px-6">
    <header className="content-page-header">
      <p className="section-kicker">About SusuPro</p>
      <h1 className="section-title">Built around the strength of saving together.</h1>
    </header>
    <div className="content-copy">
      <p>
        Susu is built on trust, consistency, and people working toward shared
        goals. SusuPro is a management interface designed to help groups keep
        those everyday details visible and organized.
      </p>
      <p>
        The project brings together a React frontend and an existing Express
        API. Its public pages, responsive layout, and route structure are ready;
        authentication and financial records still depend on the corresponding
        backend endpoints being implemented and connected.
      </p>
    </div>
    <div className="contact-panel mt-12">
      <div>
        <h2>Start with your circle</h2>
        <p>Create an account or explore the product overview. Live account access is available once the API is ready.</p>
      </div>
      <Link className="btn btn-primary" to="/features">View features <span aria-hidden="true">→</span></Link>
    </div>
  </section>
);

export default About;
