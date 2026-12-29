# G-FORCE · Design and asset prompts

## Ride refinement

Keep the builder simple and make the transition from a tabletop landscape to the real ride the central moment. Let the camera follow one path from the model through the lit station into the front seat. Keep the terrain, track and cars aligned. Use mechanical details, changing focus, water reflections, stereo sound and motion driven by ride data to establish scale.

## Design brief

This is a condensed reconstruction of the design direction from the conversation.

Build an original browser coaster game set on a turquoise lake in the Austrian Alps. Make the first view a quiet miniature landscape with orange rails on petrol-blue supports. Start the player with a gap between the first drop and the return. Fix each mountain in place. Let players build around a ridge or over a saddle and preview the real clearance along the entire curve. Offer five levels with their own rankings. Teach placement with one tap and height with one slider. Then let the player choose their own route on three progressively harder maps. Keep the original lake for free building and saved tracks. Keep the editor legible and reserve the rich scene for the first-person experience.

Fly into the front seat of the very same coaster. Reveal the viaduct, waterfall and loop at the crest of the first drop. Follow the actual edited track through inversions. Give the player a clean view, changing wind and wheel sounds, a time slider and the option of a chase camera.

Make each result measurable. Play just the new section on a quick test ride, score the entire lap and offer a full replay. Let the player advance with a single tap and save personal bests locally. Show exactly where a train stalls or forces peak. Let players race the rankings, ride another design, overlay its route, remix it and share their own.

## Refinement brief

Reduce the number of visible controls and spend the detail on the 3D model. Keep the miniature easy to read. In first person, build the steelwork, curved platform, seat hardware and rock faces for close inspection. Keep the same route through both views.

## Implementation notes

The track is a closed centripetal Catmull–Rom curve with procedural elements. It is resampled by arc length. A transported coordinate frame defines the orientation of the rails, train and camera through vertical sections. The two scenes use those same frames. The ride trajectory is integrated separately and replayed from samples so the result is independent of rendering speed. The visual assets below were generated with the built-in image generation tool and packaged as web textures.

## assets/alps.jpg

Generate a game environment texture. Extremely wide 2:1 full bleed landscape panoramic photograph for a cylindrical backdrop for a realistic 3D Alpine lake ride. This is a genuine photographic wide establishing shot across a gorgeous summer valley in the Austrian Alps from the middle of a lake. Scene fills the whole rectangle. Long irregular serrated skyline of rocky snow-dusted dramatic peaks and sunlit layered spruce-forested slopes with dark evergreen trees reaching down to the distant shore. The mountain peaks rise up nearly to the top third of frame, plenty of clear blue and warm white scattered clouds in the top 30 percent of frame. Almost all of the lower third is a continuous dense rich green spruce-covered mountain forest extending all the way to the bottom edge. Nothing close or in foreground. Waterline OUT of frame. Fine geological detail, genuine late afternoon sunlight breaking through from the upper left casting patches of light and shadow, saturated but natural colors, balanced camera exposure. Top quality crisp outdoor photography with atmospheric depth. No text, no humans, no civilization, no coaster, no structures, no borders, no interface.

## assets/spruce.png

A single realistic, mature wild Alpine Norway spruce tree in summer, isolated on transparent background. Portrait orientation. Full tree from tip to ground, slight irregularity, naturally tiered silhouette, slender taper, branches with tiny irregular needle clusters, rich forest green summer foliage, little brown trunk visible at base, realistic branch gaps, gentle sunlight on left side. Photographic quality archviz tree cutout for compositing in 3D game. Fit entire tree closely with just a small clear margin. No ground or shadow, no outline, absolutely nothing else, transparent right to the edges.

## assets/rock.jpg

A perfectly square seamless tileable rock surface texture map for real-time 3D rendering. Orthographic photograph of 8 metres by 8 metres of raw exposed warm grey Alpine gneiss cliff. Angular stone faces and diagonal bedding with irregular dark crevices, faint slate striations, fine detail at every scale. Slight variation taupe, cool grey, charcoal. Mid-gray value. Diffuse albedo map, uniform overcast ambient illumination, high photographic fidelity edge to edge, absolutely no horizon, no plants, no humans, no isolated stones, no text, no borders. Entire square is filled by contiguous natural weather-beaten vertical rock face.
