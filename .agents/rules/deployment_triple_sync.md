---
description: Triple-Sync Deployment Protocol — Local, GitHub origin main, Hostinger Live FTP
---

# 🚀 Triple-Sync Deployment Protocol

Based on [AI/DEPLOYMENT.md](file:///c:/Users/sai/Desktop/WhatsApp%20CRM/AI/DEPLOYMENT.md):

## 1. The 3-Step Synchronization Standard

Every code change or feature modification must execute all 3 steps:

1. **Local**: Edit and validate cleanly in workspace (php -l).
2. **GitHub**: Auto-commit with descriptive messages and push to origin main.
3. **Hostinger Live FTP**: Deploy modified files to /public_html/ on Hostinger server (147.93.99.134:21).

## 2. Production Details

- **FTP**: 147.93.99.134:21 (User: u602484543.yourdomain.com)
- **Database**: u602484543_demodt121 on localhost:3306
- **Website URL**: <https://yourdomain.com/>
