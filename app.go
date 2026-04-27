package main

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx context.Context
}

type DownloadJob struct {
	ID        int
	URL       string
	OutputDir string
	Quality   string
}

var (
	activeJobs  = make(map[int]*exec.Cmd)
	jobMutex   sync.Mutex
	activeJobID int
)

func NewApp() *App {
	return &App{}
}

func getYTDLPath() (string, error) {
	exePath, err := os.Executable()
	if err != nil {
		return "", err
	}
	appDir := filepath.Dir(exePath)
	
	ytDlpPath := filepath.Join(appDir, "yt-dlp.exe")
	
	if _, err := os.Stat(ytDlpPath); err == nil {
		return ytDlpPath, nil
	}
	
	if path, err := exec.LookPath("yt-dlp"); err == nil {
		return path, nil
	}
	
	if runtime.GOOS == "windows" {
		userDir, _ := os.UserHomeDir()
		ytDlpPath = filepath.Join(userDir, "yt-dlp.exe")
		if _, err := os.Stat(ytDlpPath); err == nil {
			return ytDlpPath, nil
		}
	}
	
	return "", fmt.Errorf("yt-dlp not found")
}

func downloadYTDL() error {
	exePath, err := os.Executable()
	if err != nil {
		return err
	}
	appDir := filepath.Dir(exePath)
	ytDlpPath := filepath.Join(appDir, "yt-dlp.exe")

	// Extract yt-dlp from embedded binary
	data, err := ytDlpBinary.ReadFile("yt-dlp.exe")
	if err != nil {
		return fmt.Errorf("không đọc được yt-dlp embed: %w", err)
	}

	err = os.WriteFile(ytDlpPath, data, 0755)
	if err != nil {
		return fmt.Errorf("không thể tạo file yt-dlp: %w", err)
	}

	return nil
}

func ensureYTDL() error {
	path, err := getYTDLPath()
	if err == nil && path != "" {
		// Verify yt-dlp is executable
		cmd := exec.Command(path, "--version")
		if err := cmd.Run(); err == nil {
			return nil
		}
		// yt-dlp exists but not working, try to re-extract
		fmt.Printf("yt-dlp at %s exists but not working, re-extracting...\n", path)
	}
	fmt.Println("Extracting yt-dlp from embedded binary...")
	return downloadYTDL()
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

func (a *App) SelectDirectory() string {
	result, err := wailsruntime.OpenDirectoryDialog(a.ctx, wailsruntime.OpenDialogOptions{
		Title: "Chọn thư mục lưu video",
	})
	if err != nil {
		return ""
	}
	return result
}

func (a *App) GetSettings() map[string]interface{} {
	return map[string]interface{}{
		"quality":    "best",
		"threads":    1,
		"output_dir": "",
	}
}

func (a *App) StartBatchDownload(urls []string, outputDir string, quality string, threads int) []map[string]interface{} {
	fmt.Printf("=== StartBatchDownload called ===\n")
	fmt.Printf("URLs: %v\n", urls)
	fmt.Printf("OutputDir: %s\n", outputDir)
	fmt.Printf("Quality: %s\n", quality)

	if err := ensureYTDL(); err != nil {
		return []map[string]interface{}{
			{"url": "", "success": false, "error": "Không thể tải yt-dlp: " + err.Error()},
		}
	}

	results := make([]map[string]interface{}, 0, len(urls))

	for _, url := range urls {
		url = strings.TrimSpace(url)
		if url == "" {
			continue
		}

		fmt.Printf("Downloading: %s\n", url)

		wailsruntime.EventsEmit(a.ctx, "download-started", map[string]interface{}{
			"url": url,
		})

		err := a.DownloadVideoWithQuality(url, outputDir, quality)
		fmt.Printf("Result for %s: err=%v\n", url, err)

		result := map[string]interface{}{
			"url":     url,
			"success": err == nil,
		}
		if err != nil {
			result["error"] = err.Error()
		}

		results = append(results, result)

		wailsruntime.EventsEmit(a.ctx, "download-completed", result)
	}

	fmt.Printf("=== StartBatchDownload done ===\n")
	return results
}

func (a *App) DownloadVideoWithQuality(url string, outputDir string, quality string) error {
	args := []string{
		"--no-check-certificate",
		"--user-agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
		"--newline",
		"--no-playlist",
		"--embed-thumbnail",
		"--add-metadata",
	}

	switch quality {
	case "1080p":
		args = append(args, "-f", "bestvideo[height<=1080]+bestaudio/best[height<=1080]")
	case "720p":
		args = append(args, "-f", "bestvideo[height<=720]+bestaudio/best[height<=720]")
	case "480p":
		args = append(args, "-f", "bestvideo[height<=480]+bestaudio/best[height<=480]")
	case "audio":
		args = append(args, "-x", "--audio-format", "mp3")
	default:
		args = append(args, "-f", "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best")
	}

	// TikTok: thử không dùng cookies trước, nếu lỗi mới thử với cookies
	if strings.Contains(url, "tiktok.com") {
		// Bỏ qua cookies-from-browser vì dễ lỗi khi Chrome đang mở
		args = append(args, "--no-check-certificate")
	}

	args = append(args, "--merge-output-format", "mp4")
	args = append(args, "-P", outputDir)
	args = append(args, "-o", "%(title)s.%(ext)s")
	args = append(args, url)

	ytDlpPath, err := getYTDLPath()
	if err != nil {
		return fmt.Errorf("không tìm thấy yt-dlp: %w", err)
	}
	cmd := exec.Command(ytDlpPath, args...)

	jobID := activeJobID
	activeJobID++
	activeJobs[jobID] = cmd

	stderr, err := cmd.StderrPipe()
	if err != nil {
		delete(activeJobs, jobID)
		return fmt.Errorf("lỗi tạo stderr pipe: %w", err)
	}

	if err := cmd.Start(); err != nil {
		delete(activeJobs, jobID)
		return fmt.Errorf("lỗi khởi chạy yt-dlp: %w", err)
	}

	var buffer bytes.Buffer
	buf := make([]byte, 1024)
	for {
		n, readErr := stderr.Read(buf)
		if n > 0 {
			buffer.Write(buf[:n])
			line := buffer.String()
			lines := strings.Split(line, "\n")
			for _, l := range lines[:len(lines)-1] {
				percent := extractProgress(l)
				if percent > 0 {
					wailsruntime.EventsEmit(a.ctx, "download-progress", map[string]interface{}{
						"url":      url,
						"progress": percent,
						"jobId":    jobID,
					})
				}
			}
			buffer.Reset()
			buffer.WriteString(lines[len(lines)-1])
		}
		if readErr != nil {
			break
		}
	}

	err = cmd.Wait()
	delete(activeJobs, jobID)
	return err
}

func (a *App) StopDownload(jobId int) bool {
	jobMutex.Lock()
	defer jobMutex.Unlock()

	if cmd, ok := activeJobs[jobId]; ok {
		if err := cmd.Process.Kill(); err == nil {
			delete(activeJobs, jobId)
			wailsruntime.EventsEmit(a.ctx, "download-stopped", map[string]interface{}{
				"jobId": jobId,
			})
			return true
		}
	}
	return false
}

func (a *App) StopAllDownloads() int {
	jobMutex.Lock()
	defer jobMutex.Unlock()

	count := 0
	for id, cmd := range activeJobs {
		if err := cmd.Process.Kill(); err == nil {
			delete(activeJobs, id)
			count++
		}
	}
	activeJobs = make(map[int]*exec.Cmd)

	wailsruntime.EventsEmit(a.ctx, "all-downloads-stopped", map[string]interface{}{
		"count": count,
	})

	return count
}

func (a *App) GetActiveJobs() []int {
	jobMutex.Lock()
	defer jobMutex.Unlock()

	ids := make([]int, 0, len(activeJobs))
	for id := range activeJobs {
		ids = append(ids, id)
	}
	return ids
}

func extractProgress(line string) int {
	patterns := []string{
		`\[download\]\s+(\d+\.?\d*)%`,
		`(\d+\.?\d*)\s*%`,
	}

	for _, pattern := range patterns {
		re := regexp.MustCompile(pattern)
		matches := re.FindStringSubmatch(line)
		if len(matches) > 1 {
			var percent float64
			fmt.Sscanf(matches[1], "%f", &percent)
			return int(percent)
		}
	}
	return 0
}
