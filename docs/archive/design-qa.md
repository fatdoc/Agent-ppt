# Login Page Design QA

Source visual: `/Users/docfat/Downloads/ChatGPT Image 2026年6月27日 11_32_12.png`

Implementation target: `http://localhost:3001/app`

Checks:
- Header matches the reference structure with brand at left and return-home action at right.
- Main layout matches the reference two-column composition: Harness product story on the left, login panel on the right.
- Account login, verification-code tab, registration switch, remember-me checkbox, forgot-password action, and SSO action are present and interactive.
- Existing username/password login and registration API flow are preserved.
- The page uses the existing visual asset `/images/hero-flow.png` as the product-flow visual anchor rather than placeholder art.

Known difference:
- The left illustration uses the existing Banana Slides product-flow image, so it is directionally aligned with the reference rather than an exact generated clone.

Final result: passed
