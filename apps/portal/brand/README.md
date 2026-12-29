# Customer typography

The customer [title fonts](../src/fonts.ts) and both portals’ [shared body fonts](../../../packages/ui/src/fonts.ts) use local derivatives of the [Relavium site assets](../../../../Relavium/site/assets) at `785d85d55`. The wordmark, interface and numbers use DM Sans. Sign-in and static sample headings use Fraunces at 610. Signed-in headings use DM Sans. See the [DM Sans license](../../../packages/ui/brand/dm-sans-license.txt) and [Fraunces license](fraunces-license.txt). The notices ship in the bundle and are readable under Support and in the staff footer. The [Portal mark](../../../packages/ui/src/portal-mark.tsx) uses SVG geometry and requires no fonts.

The four WOFF2 files are versioned build inputs. The source DM Sans base is unchanged. Both extended subsets supply Ğ, ğ, İ, Ş and ş. Keep the dotless ı in the base. For a typography update, check the source revision and licenses first. From this repository root, these are the equivalent export steps with FontTools 4.60.2 and WOFF2 support. The local generation used Brotli 1.2.0 at quality 11. Encoders may produce different bytes.

```sh
set -eu
src=../Relavium/site/assets
out=$(mktemp -d)
cp "$src/dm-sans.woff2" "$src/dm-sans-license.txt" "$src/fraunces-license.txt" "$out/"
for face in dm-sans fraunces
do
  python3 -m fontTools.subset "$src/$face-extended.woff2" \
    --unicodes=U+011E-011F,U+0130,U+015E-015F --flavor=woff2 \
    --output-file="$out/$face-extended.woff2"
done
python3 -m fontTools.varLib.instancer "$src/fraunces.woff2" wght=610 --output "$out/fraunces.woff2"
python3 -m fontTools.varLib.instancer "$out/fraunces-extended.woff2" wght=610 --output "$out/extended-title.woff2"
mv "$out/extended-title.woff2" "$out/fraunces-extended.woff2"
echo "$out"
```

Compare glyph coverage, language samples and byte sizes before replacing the four local files. Check both orientations of dotted and dotless I and the uppercase and lowercase forms of Ğ, Ş, Ç, Ö and Ü. Rebuild and use the [customer review procedure](../../../docs/runbooks/development-environment.md#customer-design-preview). The application build needs no FontTools installation, font CDN or sibling checkout.
