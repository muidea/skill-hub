package config

import (
	"os"
	"path/filepath"
	"sync"

	"github.com/muidea/skill-hub/pkg/errors"

	"github.com/spf13/viper"
	"gopkg.in/yaml.v3"
)

type RepositoryConfig struct {
	Name        string `mapstructure:"name" yaml:"name" json:"name"`                      // 仓库名称
	URL         string `mapstructure:"url" yaml:"url" json:"url"`                         // Git远程URL
	Branch      string `mapstructure:"branch" yaml:"branch" json:"branch"`                // 默认分支
	Enabled     bool   `mapstructure:"enabled" yaml:"enabled" json:"enabled"`             // 是否启用
	Description string `mapstructure:"description" yaml:"description" json:"description"` // 描述
	Type        string `mapstructure:"type" yaml:"type" json:"type"`                      // 类型：user/community/official
	IsArchive   bool   `mapstructure:"is_archive" yaml:"is_archive" json:"is_archive"`    // 是否为归档仓库
	LastSync    string `mapstructure:"last_sync,omitempty" yaml:"last_sync,omitempty" json:"last_sync,omitempty"`
}

type MultiRepoConfig struct {
	Enabled      bool                        `mapstructure:"enabled" yaml:"enabled" json:"enabled"`
	DefaultRepo  string                      `mapstructure:"default_repo" yaml:"default_repo" json:"default_repo"` // 默认仓库（同时是归档仓库）
	Repositories map[string]RepositoryConfig `mapstructure:"repositories" yaml:"repositories" json:"repositories"`
}

type Config struct {
	ClaudeConfigPath   string           `mapstructure:"claude_config_path"`
	CursorConfigPath   string           `mapstructure:"cursor_config_path"`
	AgyConfigPath      string           `mapstructure:"agy_config_path" yaml:"agy_config_path,omitempty" json:"agy_config_path,omitempty"`
	WorkOrchConfigPath string           `mapstructure:"workorch_config_path" yaml:"workorch_config_path,omitempty" json:"workorch_config_path,omitempty"`
	DefaultTool        string           `mapstructure:"default_tool"`
	GitToken           string           `mapstructure:"git_token"`
	MultiRepo          *MultiRepoConfig `mapstructure:"multi_repo" yaml:"multi_repo" json:"multi_repo"`
}

var (
	configMu     sync.RWMutex
	globalConfig *Config
)

// GetConfig 返回全局配置，如果未加载则先加载
func GetConfig() (*Config, error) {
	configMu.RLock()
	cfg := globalConfig
	configMu.RUnlock()
	if cfg != nil {
		return cfg, nil
	}

	configMu.Lock()
	defer configMu.Unlock()

	if globalConfig != nil {
		return globalConfig, nil
	}

	cfg, err := loadConfig()
	if err != nil {
		return nil, err
	}

	globalConfig = cfg
	return globalConfig, nil
}

// LoadConfig 加载配置文件
func LoadConfig() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}

	configMu.Lock()
	globalConfig = cfg
	configMu.Unlock()
	return nil
}

func loadConfig() (*Config, error) {
	// 支持通过环境变量指定skill-hub目录
	configDir := os.Getenv("SKILL_HUB_HOME")
	if configDir == "" {
		homeDir, err := os.UserHomeDir()
		if err != nil {
			return nil, errors.WrapWithCode(err, "LoadConfig", errors.ErrSystem, "获取用户主目录失败")
		}
		configDir = filepath.Join(homeDir, ".skill-hub")
	}

	configFile := filepath.Join(configDir, "config.yaml")

	// 检查配置文件是否存在
	if _, err := os.Stat(configFile); os.IsNotExist(err) {
		return nil, errors.ConfigNotFound("LoadConfig", configFile)
	}

	cfgViper := viper.New()
	cfgViper.SetConfigFile(configFile)
	cfgViper.SetConfigType("yaml")

	// 获取用户主目录用于其他路径
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return nil, errors.WrapWithCode(err, "LoadConfig", errors.ErrSystem, "获取用户主目录失败")
	}

	// 设置默认值
	cfgViper.SetDefault("claude_config_path", filepath.Join(homeDir, ".claude", "config.json"))
	cfgViper.SetDefault("cursor_config_path", filepath.Join(homeDir, ".cursor", "rules"))
	cfgViper.SetDefault("agy_config_path", "")
	cfgViper.SetDefault("workorch_config_path", "")
	cfgViper.SetDefault("default_tool", "open_code")
	cfgViper.SetDefault("git_token", "")

	// 多仓库配置默认值 - 强制启用多仓库模式
	cfgViper.SetDefault("multi_repo.enabled", true)
	cfgViper.SetDefault("multi_repo.default_repo", "main")

	if err := cfgViper.ReadInConfig(); err != nil {
		return nil, errors.WrapWithCode(err, "LoadConfig", errors.ErrConfigInvalid, "读取配置文件失败")
	}

	cfg := &Config{}
	if err := cfgViper.Unmarshal(cfg); err != nil {
		return nil, errors.WrapWithCode(err, "LoadConfig", errors.ErrConfigInvalid, "解析配置文件失败")
	}

	return cfg, nil
}

// GetRepoPath 获取默认仓库路径（多仓库模式）
func GetRepoPath() (string, error) {
	cfg, err := GetConfig()
	if err != nil {
		return "", errors.Wrap(err, "GetRepoPath: 获取配置失败")
	}

	// 多仓库模式：获取默认仓库路径
	if cfg.MultiRepo == nil {
		return "", errors.NewWithCode("GetRepoPath", errors.ErrConfigInvalid, "多仓库配置未初始化")
	}

	rootDir, err := GetRootDir()
	if err != nil {
		return "", err
	}

	return filepath.Join(rootDir, "repositories", cfg.MultiRepo.DefaultRepo), nil
}

// GetSkillsDir 获取技能目录路径
func GetSkillsDir() (string, error) {
	repoPath, err := GetRepoPath()
	if err != nil {
		return "", err
	}
	return filepath.Join(repoPath, "skills"), nil
}

// GetRootDir 获取Skill Hub根目录
func GetRootDir() (string, error) {
	// 支持通过环境变量指定skill-hub目录
	configDir := os.Getenv("SKILL_HUB_HOME")
	if configDir == "" {
		homeDir, err := os.UserHomeDir()
		if err != nil {
			return "", errors.WrapWithCode(err, "GetRootDir", errors.ErrSystem, "获取用户主目录失败")
		}
		configDir = filepath.Join(homeDir, ".skill-hub")
	}
	return configDir, nil
}

// GetRegistryPath 获取索引文件路径
func GetRegistryPath() (string, error) {
	rootDir, err := GetRootDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(rootDir, "registry.json"), nil
}

// GetRepositoryRegistryPath 获取指定仓库的索引文件路径
//
// 此路径位于仓库工作区内，用于读取仓库随 Git 管理的 registry.json。
// 本地重建出的派生索引必须使用 GetRepositoryCacheRegistryPath，避免修改
// 已跟踪文件并阻塞仓库同步。
func GetRepositoryRegistryPath(repoName string) (string, error) {
	repoDir, err := GetRepositoryPath(repoName)
	if err != nil {
		return "", err
	}
	return filepath.Join(repoDir, "registry.json"), nil
}

// GetRepositoryCacheRegistryPath 获取指定仓库本地派生索引的缓存路径。
func GetRepositoryCacheRegistryPath(repoName string) (string, error) {
	rootDir, err := GetRootDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(rootDir, "cache", "repositories", repoName, "registry.json"), nil
}

// GetStatePath 获取状态文件路径
func GetStatePath() (string, error) {
	rootDir, err := GetRootDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(rootDir, "state.json"), nil
}

// GetArchiveRepository 获取归档仓库配置
func (c *Config) GetArchiveRepository() (*RepositoryConfig, error) {
	// 只支持多仓库模式，默认仓库即为归档仓库
	if c.MultiRepo == nil {
		return nil, errors.NewWithCode("GetArchiveRepository", errors.ErrConfigInvalid, "多仓库配置未初始化")
	}

	repo, exists := c.MultiRepo.Repositories[c.MultiRepo.DefaultRepo]
	if !exists {
		return nil, errors.NewWithCodef("GetArchiveRepository", errors.ErrConfigInvalid, "默认仓库 '%s' 不存在", c.MultiRepo.DefaultRepo)
	}

	// 确保默认仓库标记为归档仓库
	repo.IsArchive = true
	return &repo, nil
}

// IsArchiveRepo 检查是否为归档仓库
func (rc *RepositoryConfig) IsArchiveRepo() bool {
	return rc.IsArchive
}

// GetRepositoryPath 获取指定仓库的路径
func GetRepositoryPath(repoName string) (string, error) {
	rootDir, err := GetRootDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(rootDir, "repositories", repoName), nil
}

// GetRepositoriesDir 获取所有仓库的目录
func GetRepositoriesDir() (string, error) {
	rootDir, err := GetRootDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(rootDir, "repositories"), nil
}

// SaveConfig 保存配置到文件
func SaveConfig(cfg *Config) error {
	configDir, err := GetRootDir()
	if err != nil {
		return errors.Wrap(err, "SaveConfig: 获取配置目录失败")
	}

	configFile := filepath.Join(configDir, "config.yaml")

	// 使用yaml库序列化配置
	yamlData, err := yaml.Marshal(cfg)
	if err != nil {
		return errors.WrapWithCode(err, "SaveConfig", errors.ErrFileOperation, "序列化配置失败")
	}

	if err := os.WriteFile(configFile, yamlData, 0644); err != nil {
		return errors.WrapWithCode(err, "SaveConfig", errors.ErrFileOperation, "写入配置文件失败")
	}

	// 更新全局配置
	configMu.Lock()
	globalConfig = cfg
	configMu.Unlock()

	return nil
}

// ResetForTest resets config globals. For use in tests only to avoid polluting other tests.
func ResetForTest() {
	configMu.Lock()
	globalConfig = nil
	configMu.Unlock()
}
