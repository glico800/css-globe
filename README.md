# CSS地球儀

ズームできない、ただの地球儀。スワイプでくるくる回すだけ。

https://glico800.github.io/css-globe/

## しくみ

- 世界地図（陸か海かのドット）を、緯度ごとの帯×経度ごとの柱に切ったdivに貼っている
- 柱ごとに地図の伸び縮みを変えて、球の端ほど縮んで見えるようにしている
- 回転の正体は、CSS変数 `--rot` で全部の背景を横に流しているだけ。3Dの計算はしていない
- 解像度（低・中・高）で、地図の細かさと台座の描き方が変わる
- 累計の回転数はブラウザ（localStorage）に保存される

素のHTML / CSS / JavaScript。ビルドなし、ライブラリなし。

地図データは [global-land-mask](https://github.com/toddkarin/global-land-mask) で生成。
