import React, { useState } from 'react';
import { Upload, Folder, X, Plus, FileCode, Download, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import JSZip from 'jszip';

async function detectTechStack(zipContents: JSZip): Promise<string[]> {
  const detected = new Set<string>();
  const fileNames: string[] = [];
  const extensions = new Set<string>();
  
  zipContents.forEach((relativePath, zipEntry) => {
    if (!zipEntry.dir) {
      fileNames.push(relativePath.toLowerCase());
      const ext = relativePath.split('.').pop()?.toLowerCase();
      if (ext) extensions.add(ext);
    }
  });
  
  if (extensions.has('js') || extensions.has('mjs') || extensions.has('cjs')) {
    detected.add('JavaScript');
  }
  if (extensions.has('ts')) {
    detected.add('TypeScript');
  }
  if (extensions.has('jsx') || extensions.has('tsx')) {
    detected.add('React');
  }
  
  if (extensions.has('py') || extensions.has('pyw') || extensions.has('ipynb')) {
    detected.add('Python');
  }
  if (extensions.has('ipynb')) {
    detected.add('Jupyter Notebook');
  }
  
  if (extensions.has('java') || extensions.has('jar')) {
    detected.add('Java');
  }
  if (extensions.has('kt') || extensions.has('kts')) {
    detected.add('Kotlin');
  }
  
  if (extensions.has('c') || extensions.has('h')) {
    detected.add('C');
  }
  if (extensions.has('cpp') || extensions.has('cc') || extensions.has('cxx') || extensions.has('hpp')) {
    detected.add('C++');
  }
  if (extensions.has('cs')) {
    detected.add('C#');
  }
  
  if (extensions.has('go')) {
    detected.add('Go');
  }
  
  if (extensions.has('rs')) {
    detected.add('Rust');
  }
  
  if (extensions.has('rb') || extensions.has('erb')) {
    detected.add('Ruby');
  }
  
  if (extensions.has('php')) {
    detected.add('PHP');
  }
  
  if (extensions.has('swift')) {
    detected.add('Swift');
  }
  
  if (extensions.has('dart')) {
    detected.add('Dart');
    detected.add('Flutter');
  }
  
  if (extensions.has('html') || extensions.has('htm')) {
    detected.add('HTML');
  }
  if (extensions.has('css') || extensions.has('scss') || extensions.has('sass') || extensions.has('less')) {
    detected.add('CSS');
  }
  if (extensions.has('scss') || extensions.has('sass')) {
    detected.add('Sass/SCSS');
  }
  
  if (extensions.has('vue')) {
    detected.add('Vue.js');
  }
  if (extensions.has('svelte')) {
    detected.add('Svelte');
  }
  
  if (extensions.has('sh') || extensions.has('bash')) {
    detected.add('Shell/Bash');
  }
  
  if (extensions.has('sql')) {
    detected.add('SQL');
  }
  
  if (extensions.has('r') || extensions.has('rmd')) {
    detected.add('R');
  }
  
  if (extensions.has('lua')) {
    detected.add('Lua');
  }
  
  if (extensions.has('sol')) {
    detected.add('Solidity');
  }
  
  if (extensions.has('tf')) {
    detected.add('Terraform');
  }
  
  if (fileNames.some(f => f.endsWith('package.json'))) {
    detected.add('Node.js');
  }
  
  if (fileNames.some(f => f.endsWith('requirements.txt'))) {
    detected.add('pip');
  }
  if (fileNames.some(f => f.endsWith('pyproject.toml') || f.endsWith('setup.py'))) {
    detected.add('Python');
  }
  if (fileNames.some(f => f.endsWith('pipfile'))) {
    detected.add('Pipenv');
  }
  
  if (fileNames.some(f => f.endsWith('dockerfile') || f.includes('docker-compose'))) {
    detected.add('Docker');
  }
  
  if (fileNames.some(f => f.includes('kubernetes') || f.includes('k8s'))) {
    detected.add('Kubernetes');
  }
  
  if (fileNames.some(f => f.endsWith('go.mod') || f.endsWith('go.sum'))) {
    detected.add('Go');
  }
  
  if (fileNames.some(f => f.endsWith('cargo.toml'))) {
    detected.add('Rust');
    detected.add('Cargo');
  }
  
  if (fileNames.some(f => f.endsWith('gemfile'))) {
    detected.add('Ruby');
    detected.add('Bundler');
  }
  if (fileNames.some(f => f.includes('rails'))) {
    detected.add('Ruby on Rails');
  }
  
  if (fileNames.some(f => f.endsWith('composer.json'))) {
    detected.add('PHP');
    detected.add('Composer');
  }
  if (fileNames.some(f => f.includes('laravel'))) {
    detected.add('Laravel');
  }
  
  if (fileNames.some(f => f.endsWith('.csproj') || f.endsWith('.sln'))) {
    detected.add('.NET');
  }
  
  if (fileNames.some(f => f.includes('.github/workflows'))) {
    detected.add('GitHub Actions');
  }
  
  if (fileNames.some(f => f.endsWith('.gitlab-ci.yml'))) {
    detected.add('GitLab CI');
  }
  
  if (fileNames.some(f => f.includes('tailwind.config'))) {
    detected.add('Tailwind CSS');
  }
  
  if (fileNames.some(f => f.includes('vite.config'))) {
    detected.add('Vite');
  }
  
  if (fileNames.some(f => f.includes('webpack.config'))) {
    detected.add('Webpack');
  }
  
  if (fileNames.some(f => f.includes('next.config'))) {
    detected.add('Next.js');
  }
  
  if (fileNames.some(f => f.includes('nuxt.config'))) {
    detected.add('Nuxt.js');
  }
  
  if (fileNames.some(f => f.includes('angular.json'))) {
    detected.add('Angular');
  }
  
  if (fileNames.some(f => f.endsWith('pubspec.yaml'))) {
    detected.add('Flutter');
    detected.add('Dart');
  }
  
  if (fileNames.some(f => f.endsWith('build.gradle') || f.endsWith('build.gradle.kts'))) {
    detected.add('Gradle');
  }
  
  if (fileNames.some(f => f.endsWith('pom.xml'))) {
    detected.add('Maven');
    detected.add('Java');
  }
  
  try {
    const packageJsonFiles = Object.keys(zipContents.files).filter(f => f.toLowerCase().endsWith('package.json'));
    if (packageJsonFiles.length > 0) {
      const packageJsonContent = await zipContents.file(packageJsonFiles[0])?.async('text');
      if (packageJsonContent) {
        const pkg = JSON.parse(packageJsonContent);
        const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
        
        if (allDeps) {
          if (allDeps['react'] || allDeps['react-dom']) detected.add('React');
          if (allDeps['next']) detected.add('Next.js');
          if (allDeps['vue']) detected.add('Vue.js');
          if (allDeps['nuxt']) detected.add('Nuxt.js');
          if (allDeps['@angular/core']) detected.add('Angular');
          if (allDeps['svelte']) detected.add('Svelte');
          if (allDeps['express']) detected.add('Express.js');
          if (allDeps['fastify']) detected.add('Fastify');
          if (allDeps['koa']) detected.add('Koa');
          if (allDeps['@nestjs/core']) detected.add('NestJS');
          
          if (allDeps['mongoose'] || allDeps['mongodb']) detected.add('MongoDB');
          if (allDeps['pg'] || allDeps['postgres']) detected.add('PostgreSQL');
          if (allDeps['mysql'] || allDeps['mysql2']) detected.add('MySQL');
          if (allDeps['redis'] || allDeps['ioredis']) detected.add('Redis');
          if (allDeps['prisma'] || allDeps['@prisma/client']) detected.add('Prisma');
          if (allDeps['sequelize']) detected.add('Sequelize');
          if (allDeps['typeorm']) detected.add('TypeORM');
          if (allDeps['firebase'] || allDeps['firebase-admin']) detected.add('Firebase');
          if (allDeps['@supabase/supabase-js']) detected.add('Supabase');
          
          if (allDeps['openai']) detected.add('OpenAI API');
          if (allDeps['@anthropic-ai/sdk']) detected.add('Anthropic API');
          if (allDeps['langchain'] || allDeps['@langchain/core']) detected.add('LangChain');
          if (allDeps['@tensorflow/tfjs']) detected.add('TensorFlow.js');
          if (allDeps['replicate']) detected.add('Replicate');
          
          if (allDeps['tailwindcss']) detected.add('Tailwind CSS');
          if (allDeps['bootstrap']) detected.add('Bootstrap');
          if (allDeps['@mui/material']) detected.add('Material UI');
          if (allDeps['styled-components']) detected.add('Styled Components');
          if (allDeps['@chakra-ui/react']) detected.add('Chakra UI');
          if (allDeps['sass']) detected.add('Sass/SCSS');
          
          if (allDeps['vite']) detected.add('Vite');
          if (allDeps['webpack']) detected.add('Webpack');
          if (allDeps['esbuild']) detected.add('esbuild');
          
          if (allDeps['jest']) detected.add('Jest');
          if (allDeps['vitest']) detected.add('Vitest');
          if (allDeps['cypress']) detected.add('Cypress');
          if (allDeps['@playwright/test']) detected.add('Playwright');
          
          if (allDeps['jsonwebtoken']) detected.add('JWT');
          if (allDeps['passport']) detected.add('Passport.js');
          if (allDeps['next-auth']) detected.add('NextAuth.js');
          
          if (allDeps['redux'] || allDeps['@reduxjs/toolkit']) detected.add('Redux');
          if (allDeps['zustand']) detected.add('Zustand');
          if (allDeps['mobx']) detected.add('MobX');
          
          if (allDeps['socket.io'] || allDeps['socket.io-client']) detected.add('Socket.IO');
          if (allDeps['axios']) detected.add('Axios');
          if (allDeps['graphql'] || allDeps['@apollo/client']) detected.add('GraphQL');
          if (allDeps['stripe']) detected.add('Stripe');
          if (allDeps['aws-sdk'] || allDeps['@aws-sdk/client-s3']) detected.add('AWS SDK');
          if (allDeps['electron']) detected.add('Electron');
          if (allDeps['react-native']) detected.add('React Native');
          if (allDeps['expo']) detected.add('Expo');
          if (allDeps['three']) detected.add('Three.js');
          if (allDeps['d3']) detected.add('D3.js');
        }
      }
    }
  } catch (e) {
    console.log('Could not parse package.json:', e);
  }
  
  try {
    const reqFiles = Object.keys(zipContents.files).filter(f => f.toLowerCase().endsWith('requirements.txt'));
    if (reqFiles.length > 0) {
      const reqContent = await zipContents.file(reqFiles[0])?.async('text');
      if (reqContent) {
        const lines = reqContent.split('\n').map(l => l.trim().split('==')[0].split('>=')[0].toLowerCase());
        
        if (lines.includes('flask')) detected.add('Flask');
        if (lines.includes('django')) detected.add('Django');
        if (lines.includes('fastapi')) detected.add('FastAPI');
        if (lines.includes('streamlit')) detected.add('Streamlit');
        if (lines.includes('gradio')) detected.add('Gradio');
        if (lines.includes('tensorflow')) detected.add('TensorFlow');
        if (lines.includes('torch') || lines.includes('pytorch')) detected.add('PyTorch');
        if (lines.includes('transformers')) detected.add('Hugging Face Transformers');
        if (lines.includes('langchain')) detected.add('LangChain');
        if (lines.includes('openai')) detected.add('OpenAI API');
        if (lines.includes('numpy')) detected.add('NumPy');
        if (lines.includes('pandas')) detected.add('Pandas');
        if (lines.includes('scikit-learn') || lines.includes('sklearn')) detected.add('Scikit-learn');
        if (lines.includes('opencv-python')) detected.add('OpenCV');
        if (lines.includes('celery')) detected.add('Celery');
        if (lines.includes('sqlalchemy')) detected.add('SQLAlchemy');
        if (lines.includes('boto3')) detected.add('AWS SDK (Python)');
        if (lines.includes('requests')) detected.add('Requests');
        if (lines.includes('beautifulsoup4')) detected.add('BeautifulSoup');
        if (lines.includes('scrapy')) detected.add('Scrapy');
        if (lines.includes('keras')) detected.add('Keras');
        if (lines.includes('matplotlib')) detected.add('Matplotlib');
        if (lines.includes('plotly')) detected.add('Plotly');
      }
    }
  } catch (e) {
    console.log('Could not parse requirements.txt:', e);
  }
  
  return Array.from(detected);
}


interface ExtractedFile {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  depth: number;
  displayName: string;
  isRarArchive?: boolean;
}

interface Library {
  id: string;
  zipFile?: File;
  zipFileName: string;
  zipFileSize: number;
  zipFileData?: string;
  extractedFiles: ExtractedFile[];
  isRar: boolean;
}

interface LibraryUploadSectionProps {
  onLibraryFilesChange?: (files: File[]) => void;
  onLibrariesChange: (libraries: Library[]) => void;
  onTechDetected?: (technologies: string[]) => void;
}

export function LibraryUploadSection({ onLibraryFilesChange, onLibrariesChange, onTechDetected }: LibraryUploadSectionProps) {
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const handleLibraryUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const isZip = file.name.toLowerCase().endsWith('.zip');
    const isRar = file.name.toLowerCase().endsWith('.rar');

    if (!isZip && !isRar) {
      alert('Only .zip and .rar files are accepted');
      event.target.value = '';
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      alert('File size must be under 50MB');
      event.target.value = '';
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    const progressInterval = setInterval(() => {
      setUploadProgress(prev => Math.min(prev + 10, 90));
    }, 200);

    try {
      let extractedFiles: ExtractedFile[] = [];

      if (isZip) {
        const zip = new JSZip();
        const contents = await zip.loadAsync(file);

        const filePromises: Promise<void>[] = [];
        
        contents.forEach((path, entry) => {
          if (path.startsWith('__MACOSX') || path.includes('.DS_Store') || path.startsWith('.')) {
            return;
          }

          if (!entry.dir) {
            const promise = entry.async('uint8array').then((data) => {
              extractedFiles.push({
                name: entry.name,
                path: path,
                isDirectory: false,
                size: data.length,
                depth: 0,
                displayName: '',
              });
            });
            filePromises.push(promise);
          } else {
            extractedFiles.push({
              name: entry.name,
              path: path,
              isDirectory: true,
              size: 0,
              depth: 0,
              displayName: '',
            });
          }
        });

        await Promise.all(filePromises);

        extractedFiles = extractedFiles.map(file => {
          const parts = file.path.split('/').filter(Boolean);
          return {
            ...file,
            displayName: parts[parts.length - 1] || file.name,
            depth: parts.length - 1,
          };
        });

        if (onTechDetected) {
          const detectedTech = await detectTechStack(contents);
          if (detectedTech.length > 0) {
            onTechDetected(detectedTech);
          }
        }

      } else if (isRar) {
        extractedFiles = [{
          name: file.name,
          path: file.name,
          isDirectory: false,
          size: file.size,
          depth: 0,
          displayName: file.name,
          isRarArchive: true,
        }];
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const base64Data = reader.result as string;
        
        const newLibrary: Library = {
          id: Date.now().toString(),
          zipFile: file,
          zipFileName: file.name,
          zipFileSize: file.size,
          extractedFiles,
          isRar,
        };

        const serializableLibrary = {
          id: newLibrary.id,
          zipFileName: newLibrary.zipFileName,
          zipFileSize: newLibrary.zipFileSize,
          zipFileData: base64Data,
          extractedFiles: newLibrary.extractedFiles,
          isRar: newLibrary.isRar,
        };

        const updatedLibraries = [...libraries, newLibrary];
        setLibraries(updatedLibraries);
        onLibraryFilesChange?.(updatedLibraries.map((l) => l.zipFile).filter((f): f is File => !!f));
        
        onLibrariesChange([...libraries.map(lib => ({
          id: lib.id,
          zipFileName: lib.zipFileName,
          zipFileSize: lib.zipFileSize,
          extractedFiles: lib.extractedFiles,
          isRar: lib.isRar,
        })), serializableLibrary]);

        clearInterval(progressInterval);
        setUploadProgress(100);

        setTimeout(() => {
          setIsUploading(false);
          setUploadProgress(0);
        }, 500);
      };
      
      reader.readAsDataURL(file);

    } catch (error) {
      clearInterval(progressInterval);
      setIsUploading(false);
      setUploadProgress(0);
      alert('Error reading file: ' + (error as Error).message);
    }

    event.target.value = '';
  };

  const handleRemoveLibrary = (id: string) => {
    const updatedLibraries = libraries.filter(lib => lib.id !== id);
    onLibraryFilesChange?.(updatedLibraries.map((l) => l.zipFile).filter((f): f is File => !!f));
    setLibraries(updatedLibraries);
    onLibrariesChange(updatedLibraries);
  };

  const handleDownloadZip = (library: Library) => {
    const url = URL.createObjectURL(library.zipFile);
    const a = document.createElement('a');
    a.href = url;
    a.download = library.zipFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <FileCode className="w-5 h-5" />
            Code Libraries
          </h3>
          <p className="text-sm text-muted-foreground">
            Upload .zip or .rar files containing your code
          </p>
        </div>
        <label htmlFor="library-upload">
          <Button
            type="button"
            variant="outline"
            className="gap-2"
            onClick={() => document.getElementById('library-upload')?.click()}
          >
            <Plus className="w-4 h-4" />
            Add Library
          </Button>
          <input
            id="library-upload"
            type="file"
            accept=".zip,.rar"
            className="hidden"
            onChange={handleLibraryUpload}
          />
        </label>
      </div>

      {isUploading && (
        <Card className="p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Uploading & extracting...</span>
              <span className="font-medium">{uploadProgress}%</span>
            </div>
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="bg-primary h-full transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        </Card>
      )}

      {libraries.map((library) => (
        <FileTree
          key={library.id}
          library={library}
          onRemove={() => handleRemoveLibrary(library.id)}
          onDownload={() => handleDownloadZip(library)}
        />
      ))}

      {libraries.length === 0 && !isUploading && (
        <Card className="p-8 text-center border-dashed">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Package className="w-8 h-8 text-primary" />
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            No libraries added yet. Upload a .zip or .rar file.
          </p>
          <label htmlFor="library-upload-empty">
            <Button
              type="button"
              variant="outline"
              onClick={() => document.getElementById('library-upload-empty')?.click()}
            >
              <Plus className="w-4 h-4 mr-2" />
              Upload Library (.zip / .rar)
            </Button>
            <input
              id="library-upload-empty"
              type="file"
              accept=".zip,.rar"
              className="hidden"
              onChange={handleLibraryUpload}
            />
          </label>
        </Card>
      )}
    </div>
  );
}

function FileTree({ 
  library, 
  onRemove, 
  onDownload 
}: { 
  library: Library; 
  onRemove: () => void;
  onDownload: () => void;
}) {
  const sortedFiles = [...library.extractedFiles].sort((a, b) => {
    if (a.isDirectory && !b.isDirectory) return -1;
    if (!a.isDirectory && b.isDirectory) return 1;
    return a.path.localeCompare(b.path);
  });

  return (
    <Card className="overflow-hidden">
      <div className="p-4 bg-muted/30 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Folder className="w-5 h-5 text-primary" />
          <div>
            <h4 className="font-semibold">{library.zipFileName}</h4>
            <p className="text-xs text-muted-foreground">
              {library.isRar ? '1 file' : `${library.extractedFiles.length} files`}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
        >
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="max-h-[400px] overflow-y-auto">
        {library.isRar && library.extractedFiles[0]?.isRarArchive ? (
          <div className="p-4 text-center text-sm text-muted-foreground">
            <Package className="w-8 h-8 mx-auto mb-2 opacity-50" />
            RAR contents will be visible after publishing
          </div>
        ) : (
          sortedFiles.map((file, index) => (
            <div
              key={index}
              className="px-4 py-2 hover:bg-muted/50 transition-colors flex items-center justify-between border-b border-border/50 last:border-0"
              style={{ paddingLeft: `${1 + file.depth * 1.5}rem` }}
            >
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-base flex-shrink-0">
                  {file.isDirectory ? '📁' : getFileIcon(file.name)}
                </span>
                <span className="text-sm truncate font-mono">
                  {file.displayName}
                </span>
              </div>
              {!file.isDirectory && (
                <span className="text-xs text-muted-foreground ml-4 flex-shrink-0">
                  {formatFileSize(file.size)}
                </span>
              )}
            </div>
          ))
        )}
      </div>

      <div className="p-4 bg-muted/20 border-t border-border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-medium">{library.zipFileName}</span>
            <span className="text-xs text-muted-foreground">
              ({formatFileSize(library.zipFileSize)})
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDownload}
            className="gap-2"
          >
            <Download className="w-4 h-4" />
            Download
          </Button>
        </div>
      </div>
    </Card>
  );
}

function getFileIcon(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const icons: Record<string, string> = {
    js: '📜', jsx: '📜', ts: '📜', tsx: '📜',
    py: '🐍',
    html: '🌐', css: '🎨',
    json: '📋', md: '📝', txt: '📝',
    png: '🖼️', jpg: '🖼️', jpeg: '🖼️', svg: '🖼️', gif: '🖼️',
    pdf: '📕',
    env: '🔒',
    yml: '⚙️', yaml: '⚙️', toml: '⚙️',
    sh: '⚡', bat: '⚡',
    zip: '📦', rar: '📦',
  };
  return icons[ext] || '📄';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}