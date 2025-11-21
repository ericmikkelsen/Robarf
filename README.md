# Robarf is a generative svg art tool

Robarf is an web page that let's you draw on an svg and use generative tools as your paint brushes.

## Architecture
First principle, write as little as possible. use the least amount of js and wasm as possible.

I want to use assembly script where possible to do faster computations of svg output. This is a vite project with an assembly script web worker.

We don't want do freeze up the main thread, so all computational work should be done in a web worker.

### Build process
We're gonna use vite as our build process.

### Front end
Web components should be used for interactivity. With valid inputs with labels etc

### Form factor
This shoudl work on a phone as well as it works on a desktop. I'm going to favor scrolling to controls over pushing buttons unless totally necessary.

## Human guided strokes
Each human made stroke should be in a group where the first path is the human defined path, and the following paths are the software generated paths. 

## Tools

### drawn flow fields
Create flow fields based on drawing on the canvas.
