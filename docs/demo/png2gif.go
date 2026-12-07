//go:build ignore

package main

import (
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/gif"
	_ "image/png"
	"math"
	"os"
	"path/filepath"
	"sort"
)

type manifestEntry struct {
	File    string `json:"file"`
	DelayCS int    `json:"delay_cs"`
}

type colorCount struct {
	r, g, b uint8
	count   int64
}

func rgbKey(r, g, b uint8) uint32 {
	return uint32(r)<<16 | uint32(g)<<8 | uint32(b)
}

func extractRGB(img image.Image) (int, int, []uint8) {
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	rgb := make([]uint8, w*h*3)

	switch src := img.(type) {
	case *image.NRGBA:
		for y := 0; y < h; y++ {
			rowOff := (b.Min.Y+y-src.Rect.Min.Y)*src.Stride + (b.Min.X-src.Rect.Min.X)*4
			dstOff := y * w * 3
			for x := 0; x < w; x++ {
				s := rowOff + x*4
				d := dstOff + x*3
				rgb[d] = src.Pix[s]
				rgb[d+1] = src.Pix[s+1]
				rgb[d+2] = src.Pix[s+2]
			}
		}
	case *image.RGBA:
		for y := 0; y < h; y++ {
			rowOff := (b.Min.Y+y-src.Rect.Min.Y)*src.Stride + (b.Min.X-src.Rect.Min.X)*4
			dstOff := y * w * 3
			for x := 0; x < w; x++ {
				s := rowOff + x*4
				d := dstOff + x*3
				rgb[d] = src.Pix[s]
				rgb[d+1] = src.Pix[s+1]
				rgb[d+2] = src.Pix[s+2]
			}
		}
	default:
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				c := color.NRGBAModel.Convert(img.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
				d := (y*w + x) * 3
				rgb[d] = c.R
				rgb[d+1] = c.G
				rgb[d+2] = c.B
			}
		}
	}

	return w, h, rgb
}

func buildPalette(frames [][]uint8) color.Palette {
	freq := make(map[uint32]int64, 4096)
	for _, rgb := range frames {
		for i := 0; i < len(rgb); i += 3 {
			freq[rgbKey(rgb[i], rgb[i+1], rgb[i+2])]++
		}
	}

	colors := make([]colorCount, 0, len(freq))
	for k, cnt := range freq {
		colors = append(colors, colorCount{
			r:     uint8(k >> 16),
			g:     uint8(k >> 8),
			b:     uint8(k),
			count: cnt,
		})
	}

	// Reserve index 0 for transparent delta compression.
	palette := make(color.Palette, 1, 256)
	palette[0] = color.RGBA{0, 0, 0, 0}

	if len(colors) <= 255 {
		sort.Slice(colors, func(i, j int) bool {
			return colors[i].count > colors[j].count
		})
		for _, c := range colors {
			palette = append(palette, color.RGBA{R: c.r, G: c.g, B: c.b, A: 255})
		}
		return palette
	}

	buckets := [][]colorCount{colors}
	for len(buckets) < 255 {
		bestIdx := -1
		bestScore := int64(-1)
		bestChannel := 0
		for i, bucket := range buckets {
			if len(bucket) <= 1 {
				continue
			}
			minR, maxR := uint8(255), uint8(0)
			minG, maxG := uint8(255), uint8(0)
			minB, maxB := uint8(255), uint8(0)
			var total int64
			for _, c := range bucket {
				if c.r < minR {
					minR = c.r
				}
				if c.r > maxR {
					maxR = c.r
				}
				if c.g < minG {
					minG = c.g
				}
				if c.g > maxG {
					maxG = c.g
				}
				if c.b < minB {
					minB = c.b
				}
				if c.b > maxB {
					maxB = c.b
				}
				total += c.count
			}
			rRange := int(maxR - minR)
			gRange := int(maxG - minG)
			bRange := int(maxB - minB)
			maxRange := rRange
			ch := 0
			if gRange > maxRange {
				maxRange = gRange
				ch = 1
			}
			if bRange > maxRange {
				maxRange = bRange
				ch = 2
			}
			if maxRange == 0 {
				continue
			}
			score := int64(maxRange) * total
			if score > bestScore {
				bestScore = score
				bestIdx = i
				bestChannel = ch
			}
		}
		if bestIdx < 0 {
			break
		}

		bucket := buckets[bestIdx]
		sort.Slice(bucket, func(i, j int) bool {
			switch bestChannel {
			case 0:
				return bucket[i].r < bucket[j].r
			case 1:
				return bucket[i].g < bucket[j].g
			default:
				return bucket[i].b < bucket[j].b
			}
		})

		var total int64
		for _, c := range bucket {
			total += c.count
		}
		half := total / 2
		var acc int64
		split := 1
		for i := 0; i < len(bucket)-1; i++ {
			acc += bucket[i].count
			if acc >= half {
				split = i + 1
				break
			}
		}

		left := bucket[:split]
		right := bucket[split:]
		buckets[bestIdx] = left
		buckets = append(buckets, right)
	}

	for _, bucket := range buckets {
		var sumR, sumG, sumB, total int64
		for _, c := range bucket {
			sumR += int64(c.r) * c.count
			sumG += int64(c.g) * c.count
			sumB += int64(c.b) * c.count
			total += c.count
		}
		if total == 0 {
			continue
		}
		palette = append(palette, color.RGBA{
			R: uint8(sumR / total),
			G: uint8(sumG / total),
			B: uint8(sumB / total),
			A: 255,
		})
	}
	return palette
}

func quantizeFrame(rgb []uint8, palette color.Palette, cache map[uint32]uint8) []uint8 {
	indices := make([]uint8, len(rgb)/3)
	for i := 0; i < len(indices); i++ {
		off := i * 3
		r, g, b := rgb[off], rgb[off+1], rgb[off+2]
		key := rgbKey(r, g, b)
		if idx, ok := cache[key]; ok {
			indices[i] = idx
			continue
		}
		bestIdx := uint8(1)
		bestDist := math.MaxInt
		for pIdx := 1; pIdx < len(palette); pIdx++ {
			pc := palette[pIdx].(color.RGBA)
			dr := int(r) - int(pc.R)
			dg := int(g) - int(pc.G)
			db := int(b) - int(pc.B)
			dist := dr*dr + dg*dg + db*db
			if dist < bestDist {
				bestDist = dist
				bestIdx = uint8(pIdx)
				if dist == 0 {
					break
				}
			}
		}
		cache[key] = bestIdx
		indices[i] = bestIdx
	}
	return indices
}

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintf(os.Stderr, "Usage: go run png2gif.go <manifest.json> <output.gif>\n")
		os.Exit(1)
	}

	manifestPath := os.Args[1]
	outputPath := os.Args[2]

	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to read manifest: %v\n", err)
		os.Exit(1)
	}

	var entries []manifestEntry
	if err := json.Unmarshal(raw, &entries); err != nil {
		fmt.Fprintf(os.Stderr, "failed to parse manifest: %v\n", err)
		os.Exit(1)
	}
	if len(entries) == 0 {
		fmt.Fprintf(os.Stderr, "manifest contains no frames\n")
		os.Exit(1)
	}

	manifestDir := filepath.Dir(manifestPath)
	framesRGB := make([][]uint8, 0, len(entries))
	var width, height int

	for i, entry := range entries {
		framePath := entry.File
		if !filepath.IsAbs(framePath) {
			framePath = filepath.Join(manifestDir, framePath)
		}
		f, err := os.Open(framePath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "failed to open %s: %v\n", framePath, err)
			os.Exit(1)
		}
		img, _, err := image.Decode(f)
		f.Close()
		if err != nil {
			fmt.Fprintf(os.Stderr, "failed to decode %s: %v\n", framePath, err)
			os.Exit(1)
		}
		w, h, rgb := extractRGB(img)
		if i == 0 {
			width, height = w, h
		} else if w != width || h != height {
			fmt.Fprintf(os.Stderr, "frame %s dimensions %dx%d do not match %dx%d\n", framePath, w, h, width, height)
			os.Exit(1)
		}
		framesRGB = append(framesRGB, rgb)
	}

	palette := buildPalette(framesRGB)
	cache := make(map[uint32]uint8, 4096)

	out := &gif.GIF{
		LoopCount: 0,
		Config: image.Config{
			ColorModel: palette,
			Width:      width,
			Height:     height,
		},
	}

	var prevCanvas []uint8
	totalDelayCS := 0

	for i, rgb := range framesRGB {
		delay := entries[i].DelayCS
		if delay < 1 {
			delay = 1
		}
		curr := quantizeFrame(rgb, palette, cache)

		if i == 0 {
			pm := image.NewPaletted(image.Rect(0, 0, width, height), palette)
			copy(pm.Pix, curr)
			out.Image = append(out.Image, pm)
			out.Delay = append(out.Delay, delay)
			out.Disposal = append(out.Disposal, gif.DisposalNone)
			prevCanvas = curr
			totalDelayCS += delay
			continue
		}

		minX, minY := width, height
		maxX, maxY := -1, -1
		for y := 0; y < height; y++ {
			row := y * width
			for x := 0; x < width; x++ {
				idx := row + x
				if curr[idx] != prevCanvas[idx] {
					if x < minX {
						minX = x
					}
					if x > maxX {
						maxX = x
					}
					if y < minY {
						minY = y
					}
					if y > maxY {
						maxY = y
					}
				}
			}
		}

		if maxX < minX || maxY < minY {
			last := len(out.Delay) - 1
			out.Delay[last] += delay
			totalDelayCS += delay
			continue
		}

		subRect := image.Rect(minX, minY, maxX+1, maxY+1)
		pm := image.NewPaletted(subRect, palette)
		subW := subRect.Dx()
		for y := minY; y <= maxY; y++ {
			srcRow := y * width
			dstRow := (y - minY) * subW
			for x := minX; x <= maxX; x++ {
				idx := srcRow + x
				if curr[idx] != prevCanvas[idx] {
					pm.Pix[dstRow+(x-minX)] = curr[idx]
				}
			}
		}

		out.Image = append(out.Image, pm)
		out.Delay = append(out.Delay, delay)
		out.Disposal = append(out.Disposal, gif.DisposalNone)
		prevCanvas = curr
		totalDelayCS += delay
	}

	if err := os.MkdirAll(filepath.Dir(outputPath), 0755); err != nil {
		fmt.Fprintf(os.Stderr, "failed to create output directory: %v\n", err)
		os.Exit(1)
	}

	outFile, err := os.Create(outputPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to create %s: %v\n", outputPath, err)
		os.Exit(1)
	}
	if err := gif.EncodeAll(outFile, out); err != nil {
		outFile.Close()
		fmt.Fprintf(os.Stderr, "failed to encode gif: %v\n", err)
		os.Exit(1)
	}
	if err := outFile.Close(); err != nil {
		fmt.Fprintf(os.Stderr, "failed to close %s: %v\n", outputPath, err)
		os.Exit(1)
	}

	info, err := os.Stat(outputPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to stat %s: %v\n", outputPath, err)
		os.Exit(1)
	}

	fmt.Printf("Generated %s: %d frames, %.2fs duration, %.1f KB\n",
		outputPath,
		len(out.Image),
		float64(totalDelayCS)/100.0,
		float64(info.Size())/1024.0,
	)
}
