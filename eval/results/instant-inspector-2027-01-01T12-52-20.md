# AnyMCP Instant mode driven by the MCP Inspector (no AI app), production build

> The path the store test instructions offer a reviewer without an MCP client: the release ZIP in installed Google Chrome, the release bridge package started by the MCP Inspector from the panel's stdio entry. One public practice site, read-only.

**5 of 5 checks passed.**

- anymcpVersion: 0.3.0
- artifact: /release/anymcp-extension-0.3.0.zip
- bridgePackage: https://github.com/dilipna/AnyMCP/releases/download/v0.3.0/dilipna-anymcp-bridge-0.3.0.tgz
- inspector: @modelcontextprotocol/inspector 2.21.0 (--cli mode)
- sourceTreeSha256: 828c25231a0cbc9c2bbff3e5e6fe5d68573a8bd54d9a4076cc4a227a22fafb71
- git: {"head":"72dc4087c21c7e966628ac7504480de8c9a6e302","dirty":true}
- browser: Google Chrome (real, installed) 159.0.8154.113
- os: Windows_NT 10.0.26300 x64
- method: toolbar action fired with Extensions.triggerAction, then Turn on Instant MCP; the MCP Inspector's command-line mode starts the panel's stdio entry, which forwards to the bridge on the default ports (temporary ANYMCP_HOME)
- finishedAt: 2027-01-01T12:52:20.345Z

| step | pass | detail |
|---|---|---|
| the panel shows the stdio entry for the release bridge | ✓ | cmd /c npx -y --package=https://github.com/dilipna/AnyMCP/releases/download/v0.3.0/dilipna-anymcp-bridge-0.3.0.tgz anymcp-bridge --stdio |
| Instant on for books.toscrape.com (toolbar action, then Turn on Instant MCP) | ✓ | on |
| the Inspector lists the nine Instant tools | ✓ | 11 tools: site_list, site_read, site_click, site_type, site_select, site_press_key, site_go_to, site_scroll, site_wait_for, anymcp_status, anymcp_get_run |
| the Inspector's site_read equals the page | ✓ | success; 20/20 titles |
| the Inspector's site_click (ref=e25, "Poetry") moves the tab and reads the new page | ✓ | success; tab at /catalogue/category/books/poetry_23/index.html; 19/19 titles |
