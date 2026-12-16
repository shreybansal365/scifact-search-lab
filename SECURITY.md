# Security policy

The current default branch and its deployed web client receive maintenance.

## Report a vulnerability

Use [GitHub’s private vulnerability reporting form](https://github.com/shreybansal365/scifact-search-lab/security/advisories/new). Include the affected feature, browser or runtime, expected result and a minimal example with synthetic data. Keep access tokens, real queries, reading notes and identifiers out of the report. Use [public issues](https://github.com/shreybansal365/scifact-search-lab/issues) for ordinary bugs.

## Data handling

- Ranking runs in the browser. A query can be visible to anyone receiving a copied search link. New search and paper links place the query in the URL fragment. Earlier links using an ordinary query string remain supported and can reach the host on first load.
- The browser stores saved papers, queries and notes in local storage for the site origin. They have no account sync or encryption layer. Other pages on the same origin can share storage. Avoid sensitive data. Remove the saved items or clear site data to discard the list.
- Downloads include the corpus, indexes and, on demand, the model. Hosting providers receive requests for these assets. Choosing the external paper lookup sends the title to Semantic Scholar.
- The corpus contains scientific abstracts and research annotations. A retrieval match is a reason to read the source. It cannot establish that a claim is true.

## Release controls

The public pipeline verifies data and model checksums. Pull requests run without access to the private application source. Only the main branch can use the Pages environment. A protected environment secret unlocks the encrypted source archive only for the restore step. The build checks the restored files against the committed manifest. The build checks the artifact contents before upload. A separate job holds the Pages deployment permissions. After deployment, a cleanup job removes the temporary distribution archive from GitHub Actions.
