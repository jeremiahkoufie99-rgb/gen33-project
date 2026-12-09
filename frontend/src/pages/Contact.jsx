import { Link } from 'react-router-dom';

const Contact = () => (
  <section className="content-page mx-auto w-full max-w-7xl px-6">
    <header className="content-page-header">
      <p className="section-kicker">Contact</p>
      <h1 className="section-title">Let’s keep your group moving forward.</h1>
    </header>
    <div className="content-copy">
      <p>
        SusuPro does not yet have a support inbox or contact service configured.
        We won’t show a form that appears to send a message when no message
        endpoint exists.
      </p>
    </div>
    <div className="contact-panel mt-10">
      <div>
        <h2>Need access to your group?</h2>
        <p>Use the account pages to explore the current interface. Login and registration require a working backend authentication endpoint.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link className="btn btn-outline" to="/login">Log in</Link>
        <Link className="btn btn-primary" to="/register">Create account</Link>
      </div>
    </div>
  </section>
);

export default Contact;
