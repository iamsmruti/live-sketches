import * as vscode from 'vscode';
import { convertToP5 } from 'processing-transpiler';

let livePreviewPanel: vscode.WebviewPanel | undefined;

// --- Activate Extension ---
export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('liveSketch.preview', () => {
      openLivePreview();
    })
  );
}

// --- Open Live Preview ---
function openLivePreview() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showErrorMessage('No file open. Please open a Processing (.pde) or p5.js (.js) file.');
    return;
  }

  const fileName = editor.document.fileName;
  const shortFileName = fileName.split(/[/\\]/).pop() || 'Untitled';
  const isPDE = fileName.endsWith('.pde');
  const isJS = fileName.endsWith('.js');

  if (!isPDE && !isJS) {
    vscode.window.showErrorMessage('Unsupported file type. Live Sketch supports only .pde or .js files.');
    return;
  }

  const codeText = editor.document.getText();
  if (!codeText.trim()) {
    vscode.window.showWarningMessage('The file is empty. Nothing to preview.');
    return;
  }

  if (livePreviewPanel) {
    // just bring it to front without stealing focus
    livePreviewPanel.reveal(vscode.ViewColumn.Beside); // no options object
  } else {
    livePreviewPanel = vscode.window.createWebviewPanel(
      'liveSketch',
      `Sketch Preview — ${shortFileName}`,
      vscode.ViewColumn.Beside, // side column
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    livePreviewPanel.onDidDispose(() => {
      livePreviewPanel = undefined;
    });
  }


  const panel = livePreviewPanel;

  // Function to update the webview with current code
  const updateWebview = () => {
    const currentCode = editor.document.getText();
    let jsCode = currentCode;
    let errorMessage = '';

    if (isPDE) {
      try {
        jsCode = convertToP5(currentCode);
      } catch (err) {
        errorMessage = `Processing Conversion Error: ${(err as any).message || err}`;
        jsCode = ''; // Don't execute any code if conversion fails
      }
    }

    panel.webview.html = getWebviewContent(jsCode, errorMessage);
    panel.title = `Live Sketch Preview — ${shortFileName}`;
  };

  // Initial load
  updateWebview();

  // Update on edits (debounced for better performance)
  let timeout: NodeJS.Timeout | null = null;
  const changeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
    if (event.document === editor.document) {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        updateWebview();
      }, 300); // update after 300ms
    }
  });

  // Dispose subscription when panel closes
  panel.onDidDispose(() => {
    changeSubscription.dispose();
    if (timeout) clearTimeout(timeout);
  });
}

// --- Webview Content ---
function getWebviewContent(p5Code: string, conversionError: string = '') {
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Live Sketch Preview</title>
        <script src="https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.6.0/p5.min.js"></script>
        <style>
            body { margin:0; padding:10px; font-family:'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background:#1e1e1e; color:#d4d4d4; }
            .error { background:#3c1618; border:1px solid #f85149; border-radius:6px; padding:0 16px; margin-bottom:16px; font-family:'Courier New', monospace; white-space:pre-wrap; color:#f85149; }
            .error-title { font-weight:bold; margin-bottom:8px; color:#ff6b6b; }
            .success-message { color:#7c3aed; font-size:14px; margin-bottom:10px; opacity:0.8; }
        </style>
    </head>
    <body>
        <div id="sketch-container"></div>
        <div id="error-container"></div>
        <script>
            const errorContainer = document.getElementById('error-container');
            const sketchContainer = document.getElementById('sketch-container');
            errorContainer.innerHTML = '';
            sketchContainer.innerHTML = '';
            
            if (${JSON.stringify(conversionError)}) {
                const errorDiv = document.createElement('div');
                errorDiv.className = 'error';
                errorDiv.innerHTML = \`<div class="error-title">🚨 Syntax Error</div>\${${JSON.stringify(conversionError)}}\`;
                errorContainer.appendChild(errorDiv);
            } else if (${JSON.stringify(p5Code).trim() === '""'}) {
                const messageDiv = document.createElement('div');
                messageDiv.className = 'success-message';
                messageDiv.textContent = '✨ Start coding to see your sketch here!';
                errorContainer.appendChild(messageDiv);
            } else {
                try {
                    if (window.p5Instance) { window.p5Instance.remove(); window.p5Instance=null; }
                    const codeToExecute = ${JSON.stringify(p5Code)};
                    new Function(codeToExecute);
                    eval(codeToExecute);
                } catch (error) {
                    const errorDiv = document.createElement('div');
                    errorDiv.className='error';
                    let errorType='Runtime Error', errorDetails=error.message;
                    if(error instanceof SyntaxError) errorType='Syntax Error';
                    else if(error instanceof ReferenceError) errorType='Reference Error';
                    else if(error instanceof TypeError) errorType='Type Error';
                    errorDiv.innerHTML = \`<div class="error-title">🚨 \${errorType}</div>\${errorDetails}\`;
                    errorContainer.appendChild(errorDiv);
                    console.error('Live Sketch Error:', error);
                }
            }
        </script>
    </body>
    </html>
  `;
}

// --- Deactivate Extension ---
export function deactivate() { }
