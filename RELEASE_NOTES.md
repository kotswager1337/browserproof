# BrowserProof 0.2.0

A blank HTTP 200 page can now come with evidence of a failed script, stylesheet, font, or API call. The JSON report records observed HTTP and transport failures without changing the existing PASS and FAIL rules. The two new report fields are additive in schema version 1. Entries omit URL credentials, query strings, and fragments, and the report counts failures beyond the first 50.

Try the `/broken-assets` fixture to see a failed script in a blank-page report. The release also adds contribution instructions, issue forms, and a GitHub pull-request workflow for real-browser tests.

Status: verified locally. GitHub and npm publication are pending.
