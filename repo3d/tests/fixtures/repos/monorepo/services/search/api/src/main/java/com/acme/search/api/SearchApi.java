package com.acme.search.api;

import com.acme.search.indexer.Indexer;

public final class SearchApi {
    public static void main(String[] args) {
        System.out.println(new Indexer().lookup(args.length > 0 ? args[0] : "*"));
    }
}
