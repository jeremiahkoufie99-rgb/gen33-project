# SusuPro frontend

The React 19 frontend is built with Vite, React Router, and Tailwind CSS 4.

## Development

From this directory:

```sh
npm install
npm run dev
```

Or, from the project root:

```sh
yarn dev
```

The production bundle can be checked with `npm run build`; `npm run preview`
serves that built bundle locally.

## API configuration

Set `VITE_API_URL` in the local `.env` file to the Express API base URL,
including its `/api` prefix. The checked-in local setup uses
`http://localhost:5001/api`. Do not put database credentials or JWT signing
secrets in frontend variables; Vite exposes `VITE_*` values to the browser.

Authentication screens call the backend and require it to return a token and
user profile. Dashboard, member, and contribution records are currently marked
as preview data because those backend endpoints are not implemented yet.

## Styling

Tailwind CSS 4 is enabled using `@tailwindcss/vite`; utility classes can be
used in JSX. Shared product styles and design tokens are in `src/index.css`
and `src/App.css`.
