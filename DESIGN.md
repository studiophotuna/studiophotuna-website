# Studio Photuna design guide

Studio Photuna sells software to photo booth operators. Show what guests take home, then show operators how to make it. Keep the trial and the working demo within reach.

## Four review passes

1. **Impeccable**. Give each section one job. Lead with printed photo samples on the homepage, actual software in the walkthrough and clear compatibility details on hardware pages. Keep account and checkout screens compact and predictable.
2. **UI UX Pro Max**. Check the page with a keyboard and at 320, 390, 768 and 1360 CSS pixels. Preserve visible focus, 4.5 to 1 body text contrast and generous touch areas. Verify signup and demo navigation after layout edits.
3. **No AI Design Slop**. Use the studio’s branded prints and real interface captures. Let photos and captions stand on their own. Reserve boxes for meaningful groups such as plans. Remove generic badges, glows and decorative icons that compete with the work.
4. **Animate Expo**. Translate motion principles to CSS on this static site. Keep essential information visible at rest. Use subtle perspective on the software screens. Let the screens settle flat on hover. Skip it for reduced motion and touch screens.

## Visual decisions

Use white, ink (#101116) and cobalt (#104AE5) for links and primary actions. Keep the sans-serif headlines and let warm event photographs supply the texture. Show a 2×6 strip and a four-pose 4×6 print. Keep interactive screen controls in the walkthrough. Use portraits for access, studio equipment for guides and small still lifes for reference pages.

Edit the corresponding source in content and the shared studio.css. Use studio.js for the homepage and pages.js for the guides and demo. Run npm run build to regenerate the static HTML. Check generated changes for unrelated sitemap dates.

## Account access

Use access.css for the shared full-screen dialog and account settings. Keep form controls stationary, with a visible focus outline. Keep the strips on the homepage. Avoid glossy 3D symbols. Let a subtle lift suggest the weight of a print and respect reduced motion. Keep codes and transaction details flat.
